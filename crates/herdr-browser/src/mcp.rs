use serde::Deserialize;
use serde_json::{Value, json};

pub trait RpcTransport {
    fn call(&mut self, method: &str, params: Value) -> Result<Value, String>;
}

impl<F> RpcTransport for F
where
    F: FnMut(&str, Value) -> Result<Value, String>,
{
    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self(method, params)
    }
}

pub struct BrowserMcp<T> {
    fixture_url: Option<String>,
    transport: T,
}

impl<T: RpcTransport> BrowserMcp<T> {
    pub fn new(fixture_url: Option<String>, transport: T) -> Self {
        Self {
            fixture_url,
            transport,
        }
    }

    #[cfg(test)]
    fn transport(&self) -> &T {
        &self.transport
    }

    pub fn handle_request(&mut self, request: Value) -> Option<Value> {
        let id = request.get("id").cloned();
        let method = request.get("method").and_then(Value::as_str).unwrap_or("");
        if method == "notifications/initialized" {
            return None;
        }
        let Some(id) = id else { return None };
        let result = match method {
            "initialize" => Ok(json!({
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "herdr-browser-fixture", "version": env!("CARGO_PKG_VERSION")}
            })),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({"tools": tool_definitions()})),
            "tools/call" => {
                let params = request.get("params").cloned().unwrap_or(Value::Null);
                let name = params.get("name").and_then(Value::as_str).unwrap_or("");
                let args = params
                    .get("arguments")
                    .cloned()
                    .unwrap_or_else(|| json!({}));
                Ok(self.call_tool(name, args))
            }
            _ => Err(json!({"code": -32601, "message": "method not found"})),
        };
        Some(match result {
            Ok(value) => json!({"jsonrpc":"2.0", "id":id, "result":value}),
            Err(error) => json!({"jsonrpc":"2.0", "id":id, "error":error}),
        })
    }

    fn call_tool(&mut self, name: &str, args: Value) -> Value {
        let result = match name {
            "browser_tabs" => match serde_json::from_value::<EmptyArgs>(args) {
                Ok(_) => self.tabs(),
                Err(error) => Err(format!("invalid arguments: {error}")),
            },
            "browser_snapshot" => parse_args::<TabArgs>(args).and_then(|a| self.snapshot(a)),
            "browser_click" => {
                parse_args::<ActionArgs>(args).and_then(|a| self.action("page.click", a, None))
            }
            "browser_fill" => parse_args::<FillArgs>(args).and_then(|a| {
                let FillArgs {
                    value,
                    tab_id,
                    url,
                    document_generation,
                    target,
                } = a;
                self.action(
                    "page.fill",
                    ActionArgs {
                        tab_id,
                        url,
                        document_generation,
                        target,
                    },
                    Some(value),
                )
            }),
            _ => Err(format!("unknown tool: {name}")),
        };
        let is_error = result.is_err();
        let body = match result {
            Ok(result) => json!({"ok":true,"result":result,"error":null}),
            Err(error) => json!({"ok":false,"result":null,"error":error}),
        };
        json!({
            "content": [{"type":"text", "text":body.to_string()}],
            "structuredContent": body,
            "isError": is_error
        })
    }

    fn fixture_url(&self) -> Result<&str, String> {
        let url = self
            .fixture_url
            .as_deref()
            .ok_or("fixture authorization missing")?;
        if !url.starts_with("file:///") || url.contains('?') || url.contains('#') {
            return Err("only an explicitly authorized local file fixture URL is allowed".into());
        }
        Ok(url)
    }

    fn tabs(&mut self) -> Result<Value, String> {
        let fixture_url = self.fixture_url()?.to_owned();
        let tabs = self.transport.call("tab.list", json!({}))?;
        let Some(tabs) = tabs.as_array() else {
            return Err("invalid tab.list response".into());
        };
        let allowed: Vec<_> = tabs
            .iter()
            .filter(|tab| tab.get("url").and_then(Value::as_str) == Some(fixture_url.as_str()))
            .map(|tab| {
                json!({
                    "id":tab.get("id"),
                    "url":tab.get("url"),
                    "title":tab.get("title"),
                    "document_generation":tab.get("document_generation")
                })
            })
            .collect();
        Ok(json!({"url":fixture_url,"tabs":allowed}))
    }

    fn authorize_tab(&mut self, tab_id: &str, url: &str) -> Result<Value, String> {
        let fixture_url = self.fixture_url()?.to_owned();
        if url != fixture_url {
            return Err("URL does not match the authorized fixture".into());
        }
        let tabs = self.transport.call("tab.list", json!({}))?;
        let tabs = tabs.as_array().ok_or("invalid tab.list response")?;
        let tab = tabs
            .iter()
            .find(|tab| tab.get("id").and_then(Value::as_str) == Some(tab_id))
            .ok_or("authorized tab not found")?;
        if tab.get("url").and_then(Value::as_str) != Some(url) {
            return Err("tab URL changed or is not the authorized fixture".into());
        }
        Ok(tab.clone())
    }

    fn snapshot(&mut self, args: TabArgs) -> Result<Value, String> {
        let tab = self.authorize_tab(&args.tab_id, &args.url)?;
        let snapshot = self.transport.call(
            "page.snapshot",
            json!({
                "tab_id":args.tab_id,
                "interactive":true,
                "full":true,
                "expect_url":args.url
            }),
        )?;
        if snapshot.get("tab_id").and_then(Value::as_str) != Some(args.tab_id.as_str())
            || snapshot.get("url").and_then(Value::as_str) != Some(args.url.as_str())
        {
            return Err("snapshot identity did not match the authorized tab and URL".into());
        }
        if snapshot.get("document_generation") != tab.get("document_generation") {
            return Err("snapshot document generation changed during authorization".into());
        }
        Ok(snapshot)
    }

    fn action(
        &mut self,
        method: &str,
        args: ActionArgs,
        value: Option<String>,
    ) -> Result<Value, String> {
        if !valid_ref(&args.target) {
            return Err("target must be an accessibility ref such as @e1".into());
        }
        if let Some(ref value) = value {
            if value.len() > 4096 {
                return Err("fill value exceeds 4096 bytes".into());
            }
        }
        let tab = self.authorize_tab(&args.tab_id, &args.url)?;
        let current_generation = tab
            .get("document_generation")
            .and_then(Value::as_u64)
            .ok_or("tab has no document generation")?;
        if current_generation != args.document_generation {
            return Err("browser_document_changed: generation changed".into());
        }
        self.authorize_target(method, &args)?;
        let mut params = json!({
            "tab_id":args.tab_id,
            "target":args.target,
            "document_generation":args.document_generation,
            "expect_url":args.url
        });
        if let Some(value) = value {
            params["value"] = json!(value);
        }
        let result = self.transport.call(method, params)?;
        Ok(json!({
            "tab_id":args.tab_id,
            "document_generation":args.document_generation,
            "url":args.url,
            "result":result
        }))
    }

    fn authorize_target(&mut self, method: &str, args: &ActionArgs) -> Result<(), String> {
        let query = self.transport.call(
            "page.query",
            json!({
                "tab_id":args.tab_id,
                "target":args.target,
                "attrs":["type","formaction","href"],
                "props":[],
                "all":false,
                "index":0,
                "expect_url":args.url
            }),
        )?;
        if query.get("url").and_then(Value::as_str) != Some(args.url.as_str()) {
            return Err("target query did not match the authorized fixture URL".into());
        }
        let target = query
            .get("matches")
            .and_then(Value::as_array)
            .and_then(|matches| matches.first())
            .ok_or("accessibility ref is missing or stale")?;
        let tag = target.get("tag").and_then(Value::as_str).unwrap_or("");
        let attrs = target.get("attrs").ok_or("target attributes are missing")?;
        if method == "page.click" {
            if tag != "button"
                || attrs.get("type").and_then(Value::as_str) != Some("button")
                || attrs.get("formaction").is_some_and(|v| !v.is_null())
                || attrs.get("href").is_some_and(|v| !v.is_null())
            {
                return Err("MCP click is limited to non-submitting fixture buttons".into());
            }
        } else {
            let input_type = attrs.get("type").and_then(Value::as_str).unwrap_or("text");
            if !((tag == "textarea")
                || (tag == "input"
                    && matches!(
                        input_type,
                        "text" | "email" | "search" | "tel" | "url" | "number"
                    )))
            {
                return Err("MCP fill is limited to non-password text inputs and textareas".into());
            }
        }
        Ok(())
    }
}

fn parse_args<T: for<'de> Deserialize<'de>>(args: Value) -> Result<T, String> {
    serde_json::from_value(args).map_err(|error| format!("invalid arguments: {error}"))
}

fn valid_ref(target: &str) -> bool {
    target
        .strip_prefix("@e")
        .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EmptyArgs {}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TabArgs {
    tab_id: String,
    url: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActionArgs {
    tab_id: String,
    url: String,
    document_generation: u64,
    target: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FillArgs {
    tab_id: String,
    url: String,
    document_generation: u64,
    target: String,
    value: String,
}

fn tool_definitions() -> Value {
    json!([
        {"name":"browser_tabs","description":"List tabs at the authorized local QA fixture URL.","inputSchema":{"type":"object","properties":{},"additionalProperties":false}},
        {"name":"browser_snapshot","description":"Read accessibility snapshot from the exact authorized fixture tab.","inputSchema":{"type":"object","properties":{"tab_id":{"type":"string"},"url":{"type":"string"}},"required":["tab_id","url"],"additionalProperties":false}},
        {"name":"browser_click","description":"Click a snapshot accessibility ref in the exact authorized fixture tab.","inputSchema":{"type":"object","properties":{"tab_id":{"type":"string"},"url":{"type":"string"},"document_generation":{"type":"integer","minimum":0},"target":{"type":"string","pattern":"^@e[0-9]+$"}},"required":["tab_id","url","document_generation","target"],"additionalProperties":false}},
        {"name":"browser_fill","description":"Fill a snapshot accessibility ref in the exact authorized fixture tab.","inputSchema":{"type":"object","properties":{"tab_id":{"type":"string"},"url":{"type":"string"},"document_generation":{"type":"integer","minimum":0},"target":{"type":"string","pattern":"^@e[0-9]+$"},"value":{"type":"string","maxLength":4096}},"required":["tab_id","url","document_generation","target","value"],"additionalProperties":false}}
    ])
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    #[derive(Default)]
    struct FakeIpc {
        calls: Vec<(String, Value)>,
        tabs: Value,
        clicked: bool,
        filled: Option<String>,
    }

    impl RpcTransport for FakeIpc {
        fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
            self.calls.push((method.to_owned(), params.clone()));
            match method {
                "tab.list" => Ok(self.tabs.clone()),
                "page.snapshot" => Ok(json!({
                    "tab_id": "tab-qa", "document_generation": 8,
                    "url": FIXTURE_URL, "content": "fixture", "refs": []
                })),
                "page.query" => {
                    let target = if params["target"] == "@e3" {
                        json!({"index":0,"tag":"a","attrs":{"type":null,"formaction":null,"href":"https://example.invalid/"},"props":{}})
                    } else if params["target"] == "@e4" {
                        json!({"index":0,"tag":"input","attrs":{"type":"password","formaction":null,"href":null},"props":{}})
                    } else if params["target"] == "@e2" {
                        json!({"index":0,"tag":"input","attrs":{"type":"text","formaction":null,"href":null},"props":{}})
                    } else {
                        json!({"index":0,"tag":"button","attrs":{"type":"button","formaction":null,"href":null},"props":{}})
                    };
                    Ok(json!({"url":FIXTURE_URL,"title":"fixture","matches":[target],"count":1}))
                }
                "page.click" => {
                    if params["document_generation"] != 8 {
                        return Err("browser_document_changed: generation changed".into());
                    }
                    self.clicked = true;
                    Ok(json!({"value": {"ok": true}}))
                }
                "page.fill" => {
                    if params["document_generation"] != 8 {
                        return Err("browser_document_changed: generation changed".into());
                    }
                    self.filled = params["value"].as_str().map(str::to_owned);
                    Ok(json!({"value": {"ok": true}}))
                }
                _ => Err(format!("unexpected RPC method: {method}")),
            }
        }
    }

    const FIXTURE_URL: &str = "file:///tmp/herdr-mcp-fixture/index.html";

    fn server(fake: FakeIpc) -> BrowserMcp<FakeIpc> {
        BrowserMcp::new(Some(FIXTURE_URL.into()), fake)
    }

    fn tabs() -> Value {
        json!([
                {"id":"tab-qa", "url":FIXTURE_URL, "document_generation":8, "profile_id":"private"},
            {"id":"tab-other", "url":"file:///tmp/other.html", "document_generation":2},
            {"id":"tab-web", "url":"https://example.invalid/", "document_generation":1}
        ])
    }

    fn tool_call(name: &str, arguments: Value) -> Value {
        json!({
            "jsonrpc":"2.0", "id":1, "method":"tools/call",
            "params":{"name":name,"arguments":arguments}
        })
    }

    #[test]
    fn tool_list_is_closed_to_four_typed_fixture_operations() {
        let mut mcp = server(FakeIpc::default());
        let response = mcp
            .handle_request(json!({
                "jsonrpc":"2.0", "id":1, "method":"tools/list"
            }))
            .unwrap();
        let names: Vec<_> = response["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|tool| tool["name"].as_str().unwrap())
            .collect();
        assert_eq!(
            names,
            [
                "browser_tabs",
                "browser_snapshot",
                "browser_click",
                "browser_fill"
            ]
        );
    }

    #[test]
    fn screenshot_stays_unavailable_until_ipc_returns_bounded_inline_bytes() {
        let mut mcp = server(FakeIpc::default());
        let listed = mcp
            .handle_request(json!({
                "jsonrpc":"2.0", "id":1, "method":"tools/list"
            }))
            .unwrap();
        assert!(
            listed["result"]["tools"]
                .as_array()
                .unwrap()
                .iter()
                .all(|tool| tool["name"] != "browser_screenshot")
        );

        for arguments in [
            json!({"tab_id":"tab-qa", "url":FIXTURE_URL, "document_generation":8}),
            json!({"tab_id":"tab-qa", "url":FIXTURE_URL, "document_generation":8, "path":"/tmp/arbitrary.png"}),
        ] {
            let response = mcp
                .handle_request(tool_call("browser_screenshot", arguments))
                .unwrap();
            assert_eq!(response["result"]["isError"], true);
        }
        assert!(mcp.transport().calls.is_empty());
    }

    #[test]
    fn tabs_only_returns_the_exact_authorized_local_fixture_tab() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call("browser_tabs", json!({})))
            .unwrap();
        assert_eq!(
            response["result"]["structuredContent"]["result"]["tabs"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
        assert_eq!(
            response["result"]["structuredContent"]["result"]["tabs"][0]["id"],
            "tab-qa"
        );
        assert!(
            response["result"]["structuredContent"]["result"]["tabs"][0]
                .get("profile_id")
                .is_none()
        );
    }

    #[test]
    fn snapshot_requires_the_authorized_tab_and_returns_generation() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_snapshot",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], false);
        assert_eq!(
            response["result"]["structuredContent"]["result"]["document_generation"],
            8
        );
        assert_eq!(
            response["result"]["structuredContent"]["result"]["url"],
            FIXTURE_URL
        );
    }

    #[test]
    fn click_rejects_wrong_url_before_action() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_click",
                json!({
                    "tab_id":"tab-qa", "url":"file:///tmp/other.html",
                    "document_generation":8, "target":"@e1"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        assert!(!mcp.transport().clicked);
    }

    #[test]
    fn click_forwards_generation_and_rejects_stale_generation_without_click() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_click",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL,
                    "document_generation":7, "target":"@e1"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        assert!(!mcp.transport().clicked);
        let click_calls = mcp
            .transport()
            .calls
            .iter()
            .filter(|(method, _)| method == "page.click")
            .count();
        assert_eq!(click_calls, 0);
    }

    #[test]
    fn click_accepts_current_generation_and_uses_only_page_click_rpc() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_click",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL,
                    "document_generation":8, "target":"@e1"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], false);
        assert!(mcp.transport().clicked);
        assert!(mcp.transport().calls.iter().any(|(method, params)| {
            method == "page.click" && params["document_generation"] == 8
        }));
        assert!(mcp.transport().calls.iter().all(|(method, _)| {
            ["tab.list", "page.query", "page.click"].contains(&method.as_str())
        }));
    }

    #[test]
    fn click_refuses_links_and_does_not_navigate_off_fixture() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_click",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL,
                    "document_generation":8, "target":"@e3"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        assert!(!mcp.transport().clicked);
    }

    #[test]
    fn fill_forwards_exact_fixture_tab_url_and_generation() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_fill",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL,
                    "document_generation":8, "target":"@e2", "value":"fixture value"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], false);
        assert_eq!(mcp.transport().filled.as_deref(), Some("fixture value"));
        let (_, params) = mcp
            .transport()
            .calls
            .iter()
            .find(|(method, _)| method == "page.fill")
            .unwrap();
        assert_eq!(params["document_generation"], 8);
        assert_eq!(params["expect_url"], FIXTURE_URL);
    }

    #[test]
    fn fill_refuses_password_fields_before_fill_rpc() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call(
                "browser_fill",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL,
                    "document_generation":8, "target":"@e4", "value":"not a password"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        assert!(
            !mcp.transport()
                .calls
                .iter()
                .any(|(method, _)| method == "page.fill")
        );
    }

    #[test]
    fn remote_or_unconfigured_fixture_never_reaches_ipc() {
        let mut mcp = BrowserMcp::new(Some("https://example.invalid/".into()), FakeIpc::default());
        let response = mcp
            .handle_request(tool_call("browser_tabs", json!({})))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        assert!(mcp.transport().calls.is_empty());
    }

    #[test]
    fn arbitrary_tool_and_extra_arguments_are_rejected() {
        let mut mcp = server(FakeIpc {
            tabs: tabs(),
            ..Default::default()
        });
        let response = mcp
            .handle_request(tool_call("browser_eval", json!({"code":"1+1"})))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        let response = mcp
            .handle_request(tool_call(
                "browser_fill",
                json!({
                    "tab_id":"tab-qa", "url":FIXTURE_URL,
                    "document_generation":8, "target":"@e1", "value":"x", "shell":"echo"
                }),
            ))
            .unwrap();
        assert_eq!(response["result"]["isError"], true);
        assert!(
            !mcp.transport()
                .calls
                .iter()
                .any(|(method, _)| method == "page.fill")
        );
    }
}
