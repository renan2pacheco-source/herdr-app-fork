use std::{
    fmt::Write as _,
    io::{BufRead, BufReader, Write},
    process::{Command, Stdio},
    sync::{Mutex, OnceLock, mpsc},
};

const HELPER: &str = include_str!("tray_linux.py");
const ICON: &[u8] = include_bytes!("../assets/icons/herdr-ui-icon-clean.png");
static INSTANCE: OnceLock<Mutex<Link>> = OnceLock::new();

#[derive(Debug, PartialEq)]
enum Event {
    Ready,
    Unavailable,
    Park(String, i32),
    Unpark,
    Quit,
    Exit,
}

fn parse(line: &str) -> Option<Event> {
    let mut fields = line.split_whitespace();
    let key = fields.next()?;
    let event = match key {
        "ready" => Event::Ready,
        "unavailable" => Event::Unavailable,
        "unpark" => Event::Unpark,
        "quit" => Event::Quit,
        "park" => {
            let address = fields.next()?;
            let hex = address.strip_prefix("0x")?;
            if hex.is_empty() || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
                return None;
            }
            let workspace = fields.next()?.parse::<i32>().ok().filter(|v| *v > 0)?;
            Event::Park(address.to_owned(), workspace)
        }
        _ => return None,
    };
    fields.next().is_none().then_some(event)
}

struct Link {
    ready: bool,
    commands: mpsc::SyncSender<()>,
    events: mpsc::Receiver<Event>,
    parked: Option<(String, i32)>,
}

pub(crate) fn startup() {
    if std::env::var_os("WAYLAND_DISPLAY").is_none()
        || std::env::var_os("HYPRLAND_INSTANCE_SIGNATURE").is_none()
        || std::env::var("HERDR_TRAY").as_deref() == Ok("0")
    {
        return;
    }
    let Ok(mut child) = Command::new("/usr/bin/python3")
        .args(["-I", "-u", "-c", HELPER, &std::process::id().to_string()])
        .env("GIO_USE_VFS", "local")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else { return };
    let (mut input, output) = (child.stdin.take().unwrap(), child.stdout.take().unwrap());
    let (event_tx, events) = mpsc::channel();
    let (commands, command_rx) = mpsc::sync_channel::<()>(1);
    std::thread::spawn(move || {
        for line in BufReader::new(output).lines().map_while(Result::ok) {
            if let Some(event) = parse(&line) {
                if event_tx.send(event).is_err() { break; }
            }
        }
        let _ = child.wait();
        let _ = event_tx.send(Event::Exit);
    });
    std::thread::spawn(move || {
        let mut icon = String::with_capacity(ICON.len() * 2 + 1);
        for b in ICON { let _ = write!(icon, "{b:02x}"); }
        icon.push('\n');
        if input.write_all(icon.as_bytes()).is_err() { return; }
        while command_rx.recv().is_ok() {
            if input.write_all(b"hide\n").is_err() { break; }
        }
    });
    let _ = INSTANCE.set(Mutex::new(Link { ready: false, commands, events, parked: None }));
}

/// Available tray intercepts X; inability to hide does not close the window.
pub(crate) fn try_hide() -> bool {
    let Some(mut link) = INSTANCE.get().and_then(|state| state.lock().ok()) else { return false };
    if !link.ready { return false; }
    match link.commands.try_send(()) {
        Ok(()) | Err(mpsc::TrySendError::Full(())) => true,
        Err(mpsc::TrySendError::Disconnected(())) => { link.ready = false; false }
    }
}

/// Only an explicit menu click requests a UI quit. The Herdr Core is not managed here.
pub(crate) fn take_quit() -> bool {
    let Some(mut link) = INSTANCE.get().and_then(|state| state.lock().ok()) else { return false };
    let mut quit = false;
    while let Ok(event) = link.events.try_recv() {
        match event {
            Event::Ready => link.ready = true,
            Event::Unavailable => link.ready = false,
            Event::Park(address, ws) => link.parked = Some((address, ws)),
            Event::Unpark => link.parked = None,
            Event::Quit => quit = true,
            Event::Exit => {
                link.ready = false;
                if let Some((address, ws)) = link.parked.take() {
                    // The recovery helper refuses to move anything except this process's
                    // original address if still parked in its private special workspace.
                    std::thread::spawn(move || {
                        let _ = Command::new("/usr/bin/python3")
                            .args(["-I", "-c", HELPER, "recover", &std::process::id().to_string(), &address, &ws.to_string()])
                            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
                    });
                }
            }
        }
    }
    quit
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strict_child_messages() {
        assert_eq!(parse("park 0xa3 7"), Some(Event::Park("0xa3".into(), 7)));
        for bad in ["park 0x1,window 7", "park 0x1 -7", "quit extra", "hide"] {
            assert!(parse(bad).is_none());
        }
        assert_eq!(parse("quit"), Some(Event::Quit));
    }
}
