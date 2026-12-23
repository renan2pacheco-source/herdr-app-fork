// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/util.js
function getEnumValues(entries) {
  const numericValues = Object.values(entries).filter((v) => typeof v === "number");
  const values = Object.entries(entries).filter(([k, _]) => numericValues.indexOf(+k) === -1).map(([_, v]) => v);
  return values;
}
function joinValues(array, separator = "|") {
  return array.map((val) => stringifyPrimitive(val)).join(separator);
}
function jsonStringifyReplacer(_, value) {
  if (typeof value === "bigint")
    return value.toString();
  return value;
}

class Cached {
  constructor(getter) {
    this._getter = getter;
    this._value = undefined;
  }
  get value() {
    const getter = this._getter;
    if (getter !== undefined) {
      this._value = getter();
      this._getter = undefined;
    }
    return this._value;
  }
}
function cached(getter) {
  return new Cached(getter);
}
function nullish(input) {
  return input === null || input === undefined;
}
function cleanRegex(source) {
  const start = source.startsWith("^") ? 1 : 0;
  const end = source.endsWith("$") ? source.length - 1 : source.length;
  return source.slice(start, end);
}
function floatSafeRemainder(val, step) {
  const ratio = val / step;
  const roundedRatio = Math.round(ratio);
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(ratio), 1);
  if (Math.abs(ratio - roundedRatio) < tolerance)
    return 0;
  return ratio - roundedRatio;
}
function assignProp(target, prop, value) {
  Object.defineProperty(target, prop, {
    value,
    writable: true,
    enumerable: true,
    configurable: true
  });
}
function rawShape(def) {
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  return desc?.get ? desc.get.raw : desc?.value;
}
function sourceShape(schema) {
  return rawShape(schema._zod.def) ?? schema._zod.def.shape;
}
function deferProp(target, key, getter) {
  Object.defineProperty(target, key, {
    get() {
      const value = getter();
      assignProp(this, key, value);
      return value;
    },
    enumerable: true,
    configurable: true
  });
}
function putProp(target, key, value) {
  if (key in target)
    assignProp(target, key, value);
  else
    target[key] = value;
}
function mirrorShape(target, source, keys, wrap) {
  const raw = sourceShape(source);
  for (const key of keys) {
    const desc = Object.getOwnPropertyDescriptor(raw, key);
    if (!desc.enumerable)
      continue;
    if (desc.get) {
      deferProp(target, key, () => {
        const value = source._zod.def.shape[key];
        return wrap ? wrap(value, key) : value;
      });
    } else
      putProp(target, key, wrap ? wrap(desc.value, key) : desc.value);
  }
}
function mirrorProps(target, source) {
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc.enumerable)
      continue;
    if (desc.get)
      deferProp(target, key, () => source[key]);
    else
      putProp(target, key, desc.value);
  }
}
function mergeDefs(...defs) {
  const mergedDescriptors = {};
  for (const def of defs) {
    const descriptors = Object.getOwnPropertyDescriptors(def);
    Object.assign(mergedDescriptors, descriptors);
  }
  return Object.defineProperties({}, mergedDescriptors);
}
function esc(str) {
  return JSON.stringify(str);
}
function slugify(input) {
  return input.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");
}
var captureStackTrace = "captureStackTrace" in Error ? Error.captureStackTrace : (..._args) => {};
function isObject(data) {
  return typeof data === "object" && data !== null && !Array.isArray(data);
}
var allowsEval = /* @__PURE__ */ cached(() => {
  if (globalConfig.jitless) {
    return false;
  }
  if (typeof navigator !== "undefined" && navigator?.userAgent?.includes("Cloudflare")) {
    return false;
  }
  try {
    const F = Function;
    new F("");
    return true;
  } catch (_) {
    return false;
  }
});
function isPlainObject(o) {
  if (isObject(o) === false)
    return false;
  const ctor = o.constructor;
  if (ctor === undefined)
    return true;
  if (typeof ctor !== "function")
    return true;
  const prot = ctor.prototype;
  if (isObject(prot) === false)
    return false;
  if (Object.prototype.hasOwnProperty.call(prot, "isPrototypeOf") === false) {
    return false;
  }
  return true;
}
function shallowClone(o) {
  if (isPlainObject(o))
    return { ...o };
  if (Array.isArray(o))
    return [...o];
  if (o instanceof Map)
    return new Map(o);
  if (o instanceof Set)
    return new Set(o);
  return o;
}
var propertyKeyTypes = /* @__PURE__ */ new Set(["string", "number", "symbol"]);
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function clone(inst, def, params) {
  const cl = new inst._zod.constr(def ?? inst._zod.def);
  if (!def || params?.parent)
    cl._zod.parent = inst;
  return cl;
}
function normalizeParams(_params) {
  const params = _params;
  if (!params)
    return {};
  if (typeof params === "string")
    return { error: () => params };
  if (params?.message !== undefined) {
    if (params?.error !== undefined)
      throw new Error("Cannot specify both `message` and `error` params");
    params.error = params.message;
  }
  delete params.message;
  if (typeof params.error === "string")
    return { ...params, error: () => params.error };
  return params;
}
function stringifyPrimitive(value) {
  if (typeof value === "bigint")
    return value.toString() + "n";
  if (typeof value === "string")
    return `"${value}"`;
  return `${value}`;
}
function optionalKeys(shape) {
  return Object.keys(shape).filter((k) => {
    return shape[k]._zod.optin !== undefined && shape[k]._zod.optout === "optional";
  });
}
var NUMBER_FORMAT_RANGES = /* @__PURE__ */ (() => ({
  safeint: [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-340282346638528860000000000000000000000, 340282346638528860000000000000000000000],
  float64: [-Number.MAX_VALUE, Number.MAX_VALUE]
}))();
var BIGINT_FORMAT_RANGES = {
  int64: [/* @__PURE__ */ BigInt("-9223372036854775808"), /* @__PURE__ */ BigInt("9223372036854775807")],
  uint64: [/* @__PURE__ */ BigInt(0), /* @__PURE__ */ BigInt("18446744073709551615")]
};
function pick(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".pick() cannot be used on object schemas containing refinements");
  }
  const newShape = {};
  mirrorShape(newShape, schema, maskedKeys(schema, mask));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function maskedKeys(schema, mask) {
  const raw = sourceShape(schema);
  const keys = [];
  for (const key of Reflect.ownKeys(mask)) {
    if (!Object.getOwnPropertyDescriptor(raw, key)?.enumerable) {
      throw new Error(`Unrecognized key: "${String(key)}"`);
    }
    if (mask[key])
      keys.push(key);
  }
  return keys;
}
function omit(schema, mask) {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(".omit() cannot be used on object schemas containing refinements");
  }
  const omitted = new Set(maskedKeys(schema, mask));
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)).filter((key) => !omitted.has(key)));
  return clone(schema, mergeDefs(currDef, { shape: newShape, checks: [] }));
}
function extend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to extend: expected a plain object");
  }
  const checks = schema._zod.def.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    const existingShape = sourceShape(schema);
    for (const key of Reflect.ownKeys(shape)) {
      if (Object.getOwnPropertyDescriptor(existingShape, key) !== undefined) {
        throw new Error("Cannot overwrite keys on object schemas containing refinements. Use `.safeExtend()` instead.");
      }
    }
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function extended(schema, shape) {
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)));
  mirrorProps(newShape, shape);
  return newShape;
}
function safeExtend(schema, shape) {
  if (!isPlainObject(shape)) {
    throw new Error("Invalid input to safeExtend: expected a plain object");
  }
  return clone(schema, mergeDefs(schema._zod.def, { shape: extended(schema, shape) }));
}
function merge(a, b) {
  if (!b?._zod?.def) {
    throw new Error("Invalid input to merge: expected an object schema. To merge a plain shape, use `.extend()`.");
  }
  if (a._zod.def.checks?.length) {
    throw new Error(".merge() cannot be used on object schemas containing refinements. Use .safeExtend() instead.");
  }
  const newShape = {};
  mirrorShape(newShape, a, Reflect.ownKeys(sourceShape(a)));
  mirrorShape(newShape, b, Reflect.ownKeys(sourceShape(b)));
  const def = mergeDefs(a._zod.def, {
    shape: newShape,
    get catchall() {
      return b._zod.def.catchall;
    },
    checks: b._zod.def.checks ?? []
  });
  return clone(a, def);
}
function partial(Class, schema, mask, name = "partial") {
  const currDef = schema._zod.def;
  const checks = currDef.checks;
  const hasChecks = checks && checks.length > 0;
  if (hasChecks) {
    throw new Error(`.${name}() cannot be used on object schemas containing refinements`);
  }
  const selected = mask ? new Set(maskedKeys(schema, mask)) : undefined;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), Class && ((value, key) => selected && !selected.has(key) ? value : new Class({ type: "optional", innerType: value })));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape, checks: [] }));
}
function required(Class, schema, mask) {
  const selected = mask ? new Set(maskedKeys(schema, mask)) : undefined;
  const newShape = {};
  mirrorShape(newShape, schema, Reflect.ownKeys(sourceShape(schema)), (value, key) => selected && !selected.has(key) ? value : new Class({ type: "nonoptional", innerType: value }));
  return clone(schema, mergeDefs(schema._zod.def, { shape: newShape }));
}
function aborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue !== true) {
      return true;
    }
  }
  return false;
}
function explicitlyAborted(x, startIndex = 0) {
  if (x.aborted === true)
    return true;
  for (let i = startIndex;i < x.issues.length; i++) {
    if (x.issues[i]?.continue === false) {
      return true;
    }
  }
  return false;
}
function prefixIssues(path, issues) {
  return issues.map((iss) => {
    var _a;
    (_a = iss).path ?? (_a.path = []);
    iss.path.unshift(path);
    return iss;
  });
}
function unwrapMessage(message) {
  return typeof message === "string" ? message : message?.message;
}
function sizeCaps(defChecks) {
  const caps = [];
  for (const ch of defChecks ?? []) {
    const d = ch._zod.def;
    if (!/_(length|size)$|_equals$/.test(d.check))
      break;
    const max = d.maximum ?? d.length ?? d.size;
    if (max >= 0)
      caps.push([max, ch]);
  }
  return caps;
}
function attachSchema(issues, start, inst) {
  var _a;
  for (let i = start;i < issues.length; i++) {
    (_a = issues[i]).schema ?? (_a.schema = inst);
  }
}
function finalizeIssue(iss, ctx, config) {
  var _a;
  const traits = iss.inst?._zod?.traits;
  if (traits?.has("$ZodType")) {
    if (traits.has("$ZodCheck"))
      (_a = iss).schema ?? (_a.schema = iss.inst);
    else
      iss.schema = iss.inst;
  }
  const schemaError = iss.schema !== iss.inst ? iss.schema?._zod.def?.error : undefined;
  const message = iss.message ? iss.message : unwrapMessage(iss.inst?._zod.def?.error?.(iss)) ?? unwrapMessage(schemaError?.(iss)) ?? unwrapMessage(ctx?.error?.(iss)) ?? unwrapMessage(config.customError?.(iss)) ?? unwrapMessage(config.localeError?.(iss)) ?? "Invalid input";
  const full = {};
  for (const k of Object.keys(iss)) {
    if (k === "inst" || k === "schema" || k === "continue" || k === "input" || k === "__proto__")
      continue;
    full[k] = iss[k];
  }
  full.path ?? (full.path = []);
  full.message = message;
  if (ctx?.reportInput) {
    full.input = iss.input;
  }
  return full;
}
var highSurrogate = /[\uD800-\uDBFF]/;
function codePointLength(str) {
  const units = str.length;
  if (!highSurrogate.test(str))
    return units;
  let count = units;
  for (let i = 0;i < units - 1; i++) {
    if ((str.charCodeAt(i) & 64512) === 55296 && (str.charCodeAt(i + 1) & 64512) === 56320) {
      count--;
      i++;
    }
  }
  return count;
}
function getLengthableOrigin(input) {
  if (Array.isArray(input))
    return "array";
  if (typeof input === "string")
    return "string";
  return "unknown";
}
function parsedType(data) {
  const t = typeof data;
  switch (t) {
    case "number": {
      return Number.isNaN(data) ? "nan" : "number";
    }
    case "object": {
      if (data === null) {
        return "null";
      }
      if (Array.isArray(data)) {
        return "array";
      }
      const obj = data;
      if (obj && Object.getPrototypeOf(obj) !== Object.prototype && "constructor" in obj && obj.constructor) {
        return obj.constructor.name;
      }
    }
  }
  return t;
}
function issue(...args) {
  const [iss, input, inst] = args;
  if (typeof iss === "string") {
    return {
      message: iss,
      code: "custom",
      input,
      inst
    };
  }
  return { ...iss };
}
function members(proto, table) {
  for (const key in table) {
    const desc = Object.getOwnPropertyDescriptor(table, key);
    if (desc.get)
      Object.defineProperty(proto, key, { ...desc, enumerable: false });
    else
      defineBound(proto, key, desc.value);
  }
}
function own(inst, key, value, enumerable = true) {
  Object.defineProperty(inst, key, { configurable: true, writable: true, enumerable, value });
  return value;
}
function hide(inst, key, value) {
  return own(inst, key, value, false);
}
function derived(computes, table) {
  for (const key in computes) {
    const compute = computes[key];
    Object.defineProperty(table, key, {
      configurable: true,
      enumerable: true,
      get() {
        return own(this, key, compute(this));
      },
      set(value) {
        own(this, key, value);
      }
    });
  }
  return table;
}
function defineBound(proto, key, fn) {
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      return this == null ? fn : own(this, key, fn.bind(this));
    },
    set(value) {
      own(this, key, value);
    }
  });
}
function claim(inst, sentinel) {
  const proto = Object.getPrototypeOf(inst);
  return sentinel in proto ? undefined : proto;
}
var installing;
var broke = false;
var breaker = {
  configurable: true,
  get() {
    broke = true;
    return;
  }
};
function defineLazyInternal(inst, key, compute) {
  const proto = Object.getPrototypeOf(inst._zod);
  if (key in proto && installing !== inst._zod) {
    installing = undefined;
    return;
  }
  installing = inst._zod;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      Object.defineProperty(this, key, breaker);
      const outer = broke;
      broke = false;
      try {
        const value = compute(this);
        if (broke)
          delete this[key];
        else
          Object.defineProperty(this, key, { configurable: true, writable: true, value });
        broke = broke || outer;
        return value;
      } catch (err) {
        delete this[key];
        broke = broke || outer;
        throw err;
      }
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, value });
    }
  });
}
function installLazyProp(inst, key, make, enumerable) {
  const proto = claim(inst, key);
  if (!proto)
    return;
  Object.defineProperty(proto, key, {
    configurable: true,
    get() {
      const desc = { configurable: true, writable: true, enumerable, value: undefined };
      Object.defineProperty(this, key, desc);
      desc.value = make(this);
      Object.defineProperty(this, key, desc);
      return desc.value;
    },
    set(value) {
      Object.defineProperty(this, key, { configurable: true, writable: true, enumerable, value });
    }
  });
}
var CONSTANT_CATCH = "~constantCatch";
function constantCatch(value) {
  const fn = () => value;
  fn[CONSTANT_CATCH] = true;
  return fn;
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/core.js
var _a;
var _zodDesc = { value: undefined, enumerable: false };
var _E = "captureStackTrace" in Error ? Error : null;
function newError(Definition) {
  const E = _E;
  if (E) {
    const saved = E.stackTraceLimit;
    if (typeof saved === "number") {
      try {
        E.stackTraceLimit = 0;
      } catch {
        _E = null;
        return new Definition;
      }
      try {
        return new Definition;
      } finally {
        E.stackTraceLimit = saved;
      }
    }
  }
  return new Definition;
}
function $constructor(name, initializer, proto, params) {
  const zodProto = {};
  function Internals(def) {
    this.def = def;
    this.constr = _;
    this.traits = new Set;
  }
  Internals.prototype = zodProto;
  const protoMembers = proto;
  const initialized = protoMembers && new WeakSet;
  function init(inst, def) {
    if (!inst._zod) {
      _zodDesc.value = new Internals(def);
      try {
        Object.defineProperty(inst, "_zod", _zodDesc);
      } finally {
        _zodDesc.value = undefined;
      }
    } else if (inst._zod.traits.has(name)) {
      return;
    }
    inst._zod.traits.add(name);
    initializer(inst, def);
    if (initialized) {
      const own = Object.getPrototypeOf(inst);
      const ctorProto = inst._zod.constr.prototype;
      let up = own;
      while (up && up !== ctorProto)
        up = Object.getPrototypeOf(up);
      const target = up ?? own;
      if (!initialized.has(target)) {
        initialized.add(target);
        members(target, protoMembers);
      }
    }
    const proto = _.prototype;
    for (const k in proto) {
      if (!Object.prototype.hasOwnProperty.call(proto, k))
        continue;
      if (!(k in inst)) {
        inst[k] = proto[k].bind(inst);
      }
    }
  }
  const Parent = params?.Parent ?? Object;

  class Definition extends Parent {
  }
  Object.defineProperty(Definition, "name", { value: name });
  function _(def) {
    const inst = params?.Parent ? newError(Definition) : this;
    init(inst, def);
    const deferred = inst._zod.deferred;
    if (deferred) {
      for (const fn of deferred) {
        fn();
      }
      inst._zod.deferred = undefined;
    }
    const pp = globalThis.__zod_globalConfig?.postProcessor;
    if (pp)
      pp(inst);
    return inst;
  }
  Object.defineProperty(_, "init", { value: init });
  Object.defineProperty(_, Symbol.hasInstance, {
    value: (inst) => {
      if (params?.Parent && inst instanceof params.Parent)
        return true;
      return inst?._zod?.traits?.has(name);
    }
  });
  Object.defineProperty(_, "name", { value: name });
  return _;
}
class $ZodAsyncError extends Error {
  constructor() {
    super(`Encountered Promise during synchronous parse. Use .parseAsync() instead.`);
  }
}

class $ZodEncodeError extends Error {
  constructor(name) {
    super(`Encountered unidirectional transform during encode: ${name}`);
    this.name = "ZodEncodeError";
  }
}
(_a = globalThis).__zod_globalConfig ?? (_a.__zod_globalConfig = {});
var globalConfig = globalThis.__zod_globalConfig;
function config(newConfig) {
  if (newConfig)
    Object.assign(globalConfig, newConfig);
  return globalConfig;
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/errors.js
function _getMessage() {
  const internals = this._zod;
  internals.message ?? (internals.message = JSON.stringify(internals.def, jsonStringifyReplacer, 2));
  return internals.message;
}
function _setMessage(value) {
  this._zod.message = value;
}
var _messageDesc = {
  get: _getMessage,
  set: _setMessage,
  enumerable: true,
  configurable: true
};
var _issuesDesc = { value: undefined, enumerable: false };
var _installedToString = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
var initializer = (inst, def) => {
  inst.name = "$ZodError";
  _issuesDesc.value = def;
  Object.defineProperty(inst, "issues", _issuesDesc);
  _issuesDesc.value = undefined;
  Object.defineProperty(inst, "message", _messageDesc);
  const proto = Object.getPrototypeOf(inst);
  if (!_installedToString.has(proto)) {
    _installedToString.add(proto);
    Object.defineProperty(proto, "toString", {
      configurable: true,
      enumerable: false,
      get() {
        const value = () => this.message;
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
        return value;
      },
      set(value) {
        Object.defineProperty(this, "toString", { value, configurable: true, writable: true });
      }
    });
  }
};
var $ZodError = $constructor("$ZodError", initializer);
var $ZodRealError = $constructor("$ZodError", initializer, undefined, {
  Parent: Error
});
function node(obj, key, make) {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    if (key === "__proto__") {
      Object.defineProperty(obj, key, { value: make(), writable: true, enumerable: true, configurable: true });
    } else {
      obj[key] = make();
    }
  }
  return obj[key];
}
function flattenError(error, mapper = (issue) => issue.message) {
  const fieldErrors = {};
  const formErrors = [];
  for (const sub of error.issues) {
    if (sub.path.length > 0) {
      node(fieldErrors, sub.path[0], () => []).push(mapper(sub));
    } else {
      formErrors.push(mapper(sub));
    }
  }
  return { formErrors, fieldErrors };
}
function formatError(error, mapper = (issue) => issue.message) {
  const fieldErrors = { _errors: [] };
  const processError = (error, path = []) => {
    for (const issue of error.issues) {
      if (issue.code === "invalid_union" && issue.errors.length) {
        issue.errors.map((issues) => processError({ issues }, [...path, ...issue.path]));
      } else if (issue.code === "invalid_key") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else if (issue.code === "invalid_element") {
        processError({ issues: issue.issues }, [...path, ...issue.path]);
      } else {
        const fullpath = [...path, ...issue.path];
        if (fullpath.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < fullpath.length) {
            const el = fullpath[i];
            const terminal = i === fullpath.length - 1;
            if (el === "_errors") {
              if (terminal)
                curr._errors.push(mapper(issue));
              i++;
              continue;
            }
            if (!Object.prototype.hasOwnProperty.call(curr, el)) {
              Object.defineProperty(curr, el, {
                value: { _errors: [] },
                enumerable: true,
                writable: true,
                configurable: true
              });
            }
            const node = curr[el];
            if (terminal) {
              node._errors.push(mapper(issue));
            }
            curr = node;
            i++;
          }
        }
      }
    }
  };
  processError(error);
  return fieldErrors;
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/parse.js
function finalizeParams(callee, params) {
  return { callee: params?.callee ?? callee, Err: params?.Err };
}
var _parse = (_Err) => {
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
    const result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise) {
      throw new $ZodAsyncError;
    }
    if (result.issues.length) {
      const e = new (_params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, _params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _parseAsync = (_Err) => {
  const fn = async (schema, value, _ctx, params) => {
    const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
    let result = schema._zod.run({ value, issues: [] }, ctx);
    if (result instanceof Promise)
      result = await result;
    if (result.issues.length) {
      const e = new (params?.Err ?? _Err)(result.issues.map((iss) => finalizeIssue(iss, ctx, config())));
      captureStackTrace(e, params?.callee ?? fn);
      throw e;
    }
    return result.value;
  };
  return fn;
};
var _safeParse = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: false } : { async: false };
  const result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
function failure(Err, issues, ctx) {
  let error;
  return {
    success: false,
    get error() {
      if (!error) {
        error = new Err(issues.map((iss) => finalizeIssue(iss, ctx, config())));
        issues = undefined;
        ctx = undefined;
      }
      return error;
    },
    set error(e) {
      error = e;
      issues = undefined;
      ctx = undefined;
    }
  };
}
var _safeParseAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true } : { async: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length ? failure(_Err, result.issues, ctx) : { success: true, data: result.value };
};
var COMPILE_INVALID = /* @__PURE__ */ Symbol.for("zod.compile.invalid");
var COMPILE_FALLBACK = /* @__PURE__ */ Symbol.for("zod.compile.fallback");
var validate = (schema, value, _ctx) => {
  const validator = schema._zod.bag.validator;
  if (validator !== undefined) {
    if (validator(value) !== COMPILE_INVALID)
      return true;
    if (validator.definite === true && _ctx === undefined)
      return false;
  }
  return validateFallback(schema, value, _ctx);
};
function validateFallback(schema, value, _ctx) {
  const ctx = _ctx ? { ..._ctx, async: false, abortEarly: true } : { async: false, abortEarly: true };
  const fallbackRun = schema._zod.bag.fallbackRun;
  let result;
  if (fallbackRun) {
    ctx[COMPILE_FALLBACK] = true;
    result = fallbackRun({ value, issues: [] }, ctx);
  } else {
    result = schema._zod.run({ value, issues: [] }, ctx);
  }
  if (result instanceof Promise) {
    throw new $ZodAsyncError;
  }
  return result.issues.length === 0;
}
var validateAsync = async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, async: true, abortEarly: true } : { async: true, abortEarly: true };
  let result = schema._zod.run({ value, issues: [] }, ctx);
  if (result instanceof Promise)
    result = await result;
  return result.issues.length === 0;
};
var _encode = (_Err) => {
  const parse = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return parse(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decode = (_Err) => {
  const parse = _parse(_Err);
  const fn = (schema, value, _ctx, _params) => {
    return parse(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _encodeAsync = (_Err) => {
  const parseAsync = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
    return await parseAsync(schema, value, ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _decodeAsync = (_Err) => {
  const parseAsync = _parseAsync(_Err);
  const fn = async (schema, value, _ctx, _params) => {
    return await parseAsync(schema, value, _ctx, finalizeParams(fn, _params));
  };
  return fn;
};
var _safeEncode = (_Err) => (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParse(_Err)(schema, value, ctx);
};
var _safeDecode = (_Err) => (schema, value, _ctx) => {
  return _safeParse(_Err)(schema, value, _ctx);
};
var _safeEncodeAsync = (_Err) => async (schema, value, _ctx) => {
  const ctx = _ctx ? { ..._ctx, direction: "backward" } : { direction: "backward" };
  return _safeParseAsync(_Err)(schema, value, ctx);
};
var _safeDecodeAsync = (_Err) => async (schema, value, _ctx) => {
  return _safeParseAsync(_Err)(schema, value, _ctx);
};
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/regexes.js
var cuid = /^[cC][0-9a-z]{6,}$/;
var cuid2 = /^[0-9a-z]+$/;
var ulid = /^[0-7][0-9A-HJKMNP-TV-Za-hjkmnp-tv-z]{25}$/;
var xid = /^[0-9a-vA-V]{20}$/;
var ksuid = /^[A-Za-z0-9]{27}$/;
var nanoid = /^[a-zA-Z0-9_-]{21}$/;
function nanoidOfLength(length) {
  return new RegExp(`^[a-zA-Z0-9_-]{${length}}$`);
}
var duration = /^P(?:(\d+W)|(?!.*W)(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+([.,]\d+)?S)?)?)$/;
var guid = /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/;
var uuid = (version) => {
  if (!version)
    return /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
  return new RegExp(`^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-${version}[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$`);
};
var email = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
var _emoji = `^(?=[\\s\\S]*[\\p{Extended_Pictographic}\\p{Regional_Indicator}\\u20E3])[\\p{Extended_Pictographic}\\p{Emoji_Component}]+$`;
function emoji() {
  return new RegExp(_emoji, "u");
}
var ipv4 = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))$/;
var cidrv4 = /^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/([0-9]|[1-2][0-9]|3[0-2])$/;
var cidrv6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64 = /^$|^(?:[0-9a-zA-Z+/]{4})*(?:(?:[0-9a-zA-Z+/]{2}==)|(?:[0-9a-zA-Z+/]{3}=))?$/;
var base64url = /^(?:[A-Za-z0-9_-]{4})*(?:[A-Za-z0-9_-]{2,3})?$/;
var httpProtocol = /^https?$/;
var e164 = /^\+[1-9]\d{6,14}$/;
var dateSource = `(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))`;
function anchor(source) {
  return new RegExp(`^${source}$`);
}
var date = /* @__PURE__ */ anchor(dateSource);
function timeSource(args) {
  const hhmm = `(?:[01]\\d|2[0-3]):[0-5]\\d`;
  const regex = typeof args.precision === "number" ? args.precision === -1 ? `${hhmm}` : args.precision === 0 ? `${hhmm}:[0-5]\\d` : `${hhmm}:[0-5]\\d\\.\\d{${args.precision}}` : args.seconds ? `${hhmm}:[0-5]\\d(?:\\.\\d+)?` : `${hhmm}(?::[0-5]\\d(?:\\.\\d+)?)?`;
  return regex;
}
function time(args) {
  return new RegExp(`^${timeSource(args)}$`);
}
function datetime(args) {
  const opts = ["Z"];
  if (args.offset)
    opts.push(`([+-](?:[01]\\d|2[0-3]):[0-5]\\d)`);
  const qualified = `${timeSource({ precision: args.precision, seconds: true })}(?:${opts.join("|")})`;
  const timeRegex = args.local ? `${qualified}|${timeSource({ precision: args.precision })}` : qualified;
  return new RegExp(`^${dateSource}T(?:${timeRegex})$`);
}
var anyString = /^[\s\S]{0,}$/;
var number = /^-?\d+(?:\.\d+)?$/;
var boolean = /^(?:true|false)$/i;
var _null = /^null$/i;
var lowercase = /^[^A-Z]*$/;
var uppercase = /^[^a-z]*$/;

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/checks.js
var $ZodCheck = /* @__PURE__ */ $constructor("$ZodCheck", (inst, def) => {
  var _a;
  inst._zod ?? (inst._zod = {});
  inst._zod.def = def;
  (_a = inst._zod).onattach ?? (_a.onattach = []);
});
var _whenHasLength = (payload) => {
  const val = payload.value;
  return !nullish(val) && val.length !== undefined;
};
var numericOriginMap = {
  number: "number",
  bigint: "bigint",
  object: "date"
};
var $ZodCheckLessThan = /* @__PURE__ */ $constructor("$ZodCheckLessThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value <= def.value : payload.value < def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_big",
      maximum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckGreaterThan = /* @__PURE__ */ $constructor("$ZodCheckGreaterThan", (inst, def) => {
  $ZodCheck.init(inst, def);
  const origin = numericOriginMap[typeof def.value];
  inst._zod.check = (payload) => {
    if (def.inclusive ? payload.value >= def.value : payload.value > def.value) {
      return;
    }
    payload.issues.push({
      origin: numericOriginMap[typeof payload.value] ?? origin,
      code: "too_small",
      minimum: typeof def.value === "object" ? def.value.getTime() : def.value,
      input: payload.value,
      inclusive: def.inclusive,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMultipleOf = /* @__PURE__ */ $constructor("$ZodCheckMultipleOf", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    if (typeof payload.value !== typeof def.value)
      throw new Error("Cannot mix number and bigint in multiple_of check.");
    const isMultiple = typeof payload.value === "bigint" ? def.value !== BigInt(0) && payload.value % def.value === BigInt(0) : floatSafeRemainder(payload.value, def.value) === 0;
    if (isMultiple)
      return;
    payload.issues.push({
      origin: typeof payload.value,
      code: "not_multiple_of",
      divisor: def.value,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckNumberFormat = /* @__PURE__ */ $constructor("$ZodCheckNumberFormat", (inst, def) => {
  $ZodCheck.init(inst, def);
  def.format = def.format || "float64";
  const isInt = def.format?.includes("int");
  const origin = isInt ? "int" : "number";
  const [minimum, maximum] = NUMBER_FORMAT_RANGES[def.format];
  inst._zod.check = (payload) => {
    const input = payload.value;
    if (isInt) {
      if (!Number.isInteger(input)) {
        payload.issues.push({
          expected: origin,
          format: def.format,
          code: "invalid_type",
          continue: false,
          input,
          inst
        });
        return;
      }
      if (!Number.isSafeInteger(input)) {
        if (input > 0) {
          payload.issues.push({
            input,
            code: "too_big",
            maximum: Number.MAX_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        } else {
          payload.issues.push({
            input,
            code: "too_small",
            minimum: Number.MIN_SAFE_INTEGER,
            note: "Integers must be within the safe integer range.",
            inst,
            origin,
            inclusive: true,
            continue: !def.abort
          });
        }
        return;
      }
    }
    if (input < minimum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_small",
        minimum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
    if (input > maximum) {
      payload.issues.push({
        origin: "number",
        input,
        code: "too_big",
        maximum,
        inclusive: true,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCheckMaxLength = /* @__PURE__ */ $constructor("$ZodCheckMaxLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units > def.maximum ? codePointLength(input) : units;
    if (length <= def.maximum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_big",
      maximum: def.maximum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckMinLength = /* @__PURE__ */ $constructor("$ZodCheckMinLength", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.minimum && units < def.minimum * 2 ? codePointLength(input) : units;
    if (length >= def.minimum)
      return;
    const origin = getLengthableOrigin(input);
    payload.issues.push({
      origin,
      code: "too_small",
      minimum: def.minimum,
      inclusive: true,
      input,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLengthEquals = /* @__PURE__ */ $constructor("$ZodCheckLengthEquals", (inst, def) => {
  var _a;
  $ZodCheck.init(inst, def);
  (_a = inst._zod.def).when ?? (_a.when = _whenHasLength);
  inst._zod.check = (payload) => {
    const input = payload.value;
    const units = input.length;
    const length = typeof input === "string" && units >= def.length && units <= def.length * 2 ? codePointLength(input) : units;
    if (length === def.length)
      return;
    const origin = getLengthableOrigin(input);
    const tooBig = length > def.length;
    payload.issues.push({
      origin,
      ...tooBig ? { code: "too_big", maximum: def.length } : { code: "too_small", minimum: def.length },
      inclusive: true,
      exact: true,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStringFormat = /* @__PURE__ */ $constructor("$ZodCheckStringFormat", (inst, def) => {
  var _a, _b;
  $ZodCheck.init(inst, def);
  if (def.pattern)
    (_a = inst._zod).check ?? (_a.check = (payload) => {
      def.pattern.lastIndex = 0;
      if (def.pattern.test(payload.value))
        return;
      payload.issues.push({
        origin: "string",
        code: "invalid_format",
        format: def.format,
        input: payload.value,
        ...def.pattern ? { pattern: def.pattern.toString() } : {},
        inst,
        continue: !def.abort
      });
    });
  else
    (_b = inst._zod).check ?? (_b.check = () => {});
});
var $ZodCheckRegex = /* @__PURE__ */ $constructor("$ZodCheckRegex", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    def.pattern.lastIndex = 0;
    if (def.pattern.test(payload.value))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "regex",
      input: payload.value,
      pattern: def.pattern.toString(),
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckLowerCase = /* @__PURE__ */ $constructor("$ZodCheckLowerCase", (inst, def) => {
  def.pattern ?? (def.pattern = lowercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckUpperCase = /* @__PURE__ */ $constructor("$ZodCheckUpperCase", (inst, def) => {
  def.pattern ?? (def.pattern = uppercase);
  $ZodCheckStringFormat.init(inst, def);
});
var $ZodCheckIncludes = /* @__PURE__ */ $constructor("$ZodCheckIncludes", (inst, def) => {
  $ZodCheck.init(inst, def);
  const escapedRegex = escapeRegex(def.includes);
  const pattern = new RegExp(typeof def.position === "number" ? `^.{${def.position},}${escapedRegex}` : escapedRegex);
  def.pattern = pattern;
  inst._zod.check = (payload) => {
    if (payload.value.includes(def.includes, def.position))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "includes",
      includes: def.includes,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckStartsWith = /* @__PURE__ */ $constructor("$ZodCheckStartsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`^${escapeRegex(def.prefix)}.*`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.startsWith(def.prefix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "starts_with",
      prefix: def.prefix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckEndsWith = /* @__PURE__ */ $constructor("$ZodCheckEndsWith", (inst, def) => {
  $ZodCheck.init(inst, def);
  const pattern = new RegExp(`.*${escapeRegex(def.suffix)}$`);
  def.pattern ?? (def.pattern = pattern);
  inst._zod.check = (payload) => {
    if (payload.value.endsWith(def.suffix))
      return;
    payload.issues.push({
      origin: "string",
      code: "invalid_format",
      format: "ends_with",
      suffix: def.suffix,
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodCheckOverwrite = /* @__PURE__ */ $constructor("$ZodCheckOverwrite", (inst, def) => {
  $ZodCheck.init(inst, def);
  inst._zod.check = (payload) => {
    payload.value = def.tx(payload.value);
  };
});

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/doc.js
class Doc {
  constructor(args = [], closed = {}) {
    this.content = [];
    this.indent = 0;
    this.args = args;
    this.closed = closed;
  }
  indented(fn) {
    this.indent += 1;
    try {
      fn(this);
    } finally {
      this.indent -= 1;
    }
  }
  write(arg) {
    if (typeof arg === "function") {
      arg(this, { execution: "sync" });
      arg(this, { execution: "async" });
      return;
    }
    const content = arg;
    const lines = content.split(`
`).filter((x) => x);
    const minIndent = Math.min(...lines.map((x) => x.length - x.trimStart().length));
    const dedented = lines.map((x) => x.slice(minIndent)).map((x) => " ".repeat(this.indent * 2) + x);
    for (const line of dedented) {
      this.content.push(line);
    }
  }
  compile() {
    const F = Function;
    const content = this?.content ?? [``];
    const factory = new F(...Object.keys(this.closed), `return function (${this.args.join(", ")}) {
${content.join(`
`)}
};`);
    return factory(...Object.values(this.closed));
  }
}

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/versions.js
var version = {
  major: 4,
  minor: 6,
  patch: 7
};

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/schemas.js
var $ZodType = /* @__PURE__ */ $constructor("$ZodType", (inst, def) => {
  var _a;
  inst ?? (inst = {});
  inst._zod.def = def;
  inst._zod.bag = inst._zod.bag || {};
  inst._zod.version = version;
  const defChecks = inst._zod.def.checks;
  const checks = inst._zod.traits.has("$ZodCheck") ? [inst, ...defChecks ?? []] : defChecks?.length ? [...defChecks] : [];
  for (const ch of checks) {
    for (const fn of ch._zod.onattach) {
      fn(inst);
    }
  }
  if (checks.length === 0) {
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred?.push(() => {
      inst._zod.run = inst._zod.parse;
    });
  } else {
    const runChecks = (payload, checks, ctx) => {
      if (payload.memo)
        return payload;
      let isAborted = aborted(payload);
      let asyncResult;
      for (const ch of checks) {
        if (ch._zod.def.when) {
          if (explicitlyAborted(payload))
            continue;
          const shouldRun = ch._zod.def.when(payload);
          if (!shouldRun)
            continue;
        } else if (isAborted) {
          continue;
        }
        const currLen = payload.issues.length;
        const _ = ch._zod.check(payload);
        if (_ instanceof Promise && ctx?.async === false) {
          throw new $ZodAsyncError;
        }
        if (asyncResult || _ instanceof Promise) {
          asyncResult = (asyncResult ?? Promise.resolve()).then(async () => {
            await _;
            const nextLen = payload.issues.length;
            if (nextLen === currLen)
              return;
            attachSchema(payload.issues, currLen, inst);
            if (!isAborted)
              isAborted = aborted(payload, currLen);
          });
        } else {
          const nextLen = payload.issues.length;
          if (nextLen === currLen)
            continue;
          attachSchema(payload.issues, currLen, inst);
          if (!isAborted)
            isAborted = aborted(payload, currLen);
        }
      }
      if (asyncResult) {
        return asyncResult.then(() => {
          return payload;
        });
      }
      return payload;
    };
    const handleCanaryResult = (canary, payload, ctx) => {
      if (aborted(canary)) {
        canary.aborted = true;
        return canary;
      }
      const checkResult = runChecks(payload, checks, ctx);
      if (checkResult instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return checkResult.then((checkResult) => inst._zod.parse(checkResult, ctx));
      }
      return inst._zod.parse(checkResult, ctx);
    };
    inst._zod.run = (payload, ctx) => {
      if (ctx.skipChecks) {
        return inst._zod.parse(payload, ctx);
      }
      if (ctx.direction === "backward") {
        const canary = inst._zod.parse({ value: payload.value, issues: [] }, { ...ctx, skipChecks: true });
        if (canary instanceof Promise) {
          return canary.then((canary) => {
            return handleCanaryResult(canary, payload, ctx);
          });
        }
        return handleCanaryResult(canary, payload, ctx);
      }
      const result = inst._zod.parse(payload, ctx);
      if (result instanceof Promise) {
        if (ctx.async === false)
          throw new $ZodAsyncError;
        return result.then((result) => runChecks(result, checks, ctx));
      }
      return runChecks(result, checks, ctx);
    };
  }
}, {
  get "~standard"() {
    return hide(this, "~standard", standardProps(this));
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  }
});
var toStandardResult = (r, ctx) => r.issues.length ? { issues: r.issues.map((iss) => finalizeIssue(iss, ctx, config())) } : { value: r.value };
async function validateAsync2(inst, value) {
  const ctx = { async: true };
  return toStandardResult(await inst._zod.run({ value, issues: [] }, ctx), ctx);
}
function standardProps(inst) {
  return {
    validate: (value) => {
      const ctx = { async: false };
      try {
        const r = inst._zod.run({ value, issues: [] }, ctx);
        if (!(r instanceof Promise))
          return toStandardResult(r, ctx);
      } catch (_) {}
      return validateAsync2(inst, value);
    },
    vendor: "zod",
    version: 1
  };
}
var $ZodString = /* @__PURE__ */ $constructor("$ZodString", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = def.pattern ?? anyString;
  inst._zod.parse = (payload, _) => {
    if (def.coerce)
      try {
        payload.value = String(payload.value);
      } catch (_) {}
    if (typeof payload.value === "string")
      return payload;
    payload.issues.push({
      expected: "string",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
var $ZodStringFormat = /* @__PURE__ */ $constructor("$ZodStringFormat", (inst, def) => {
  $ZodCheckStringFormat.init(inst, def);
  $ZodString.init(inst, def);
});
var $ZodGUID = /* @__PURE__ */ $constructor("$ZodGUID", (inst, def) => {
  def.pattern ?? (def.pattern = guid);
  $ZodStringFormat.init(inst, def);
});
var $ZodUUID = /* @__PURE__ */ $constructor("$ZodUUID", (inst, def) => {
  if (def.version) {
    const versionMap = {
      v1: 1,
      v2: 2,
      v3: 3,
      v4: 4,
      v5: 5,
      v6: 6,
      v7: 7,
      v8: 8
    };
    const v = versionMap[def.version];
    if (v === undefined)
      throw new Error(`Invalid UUID version: "${def.version}"`);
    def.pattern ?? (def.pattern = uuid(v));
  } else
    def.pattern ?? (def.pattern = uuid());
  $ZodStringFormat.init(inst, def);
});
var $ZodEmail = /* @__PURE__ */ $constructor("$ZodEmail", (inst, def) => {
  def.pattern ?? (def.pattern = email);
  $ZodStringFormat.init(inst, def);
});
var URL_BAD_FORMAT = 1;
var URL_UNPARSEABLE = 2;
function canParseURL(input) {
  try {
    if (typeof URL !== "undefined" && typeof URL.canParse === "function")
      return URL.canParse(input);
    new URL(input);
    return true;
  } catch {
    return false;
  }
}
function validateURL(trimmed, def) {
  if (!("normalize" in def) && !("hostname" in def) && !("protocol" in def)) {
    return canParseURL(trimmed) || URL_UNPARSEABLE;
  }
  return parseURLObject(trimmed, def);
}
function parseURLObject(trimmed, def) {
  if (!def.normalize && def.protocol?.source === httpProtocol.source && !/^https?:\/\//i.test(trimmed)) {
    return URL_BAD_FORMAT;
  }
  try {
    if (typeof URL !== "undefined") {
      const URLStatic = URL;
      if (typeof URLStatic.parse === "function")
        return URLStatic.parse(trimmed) ?? URL_UNPARSEABLE;
    }
    return new URL(trimmed);
  } catch {
    return URL_UNPARSEABLE;
  }
}
var asciiTabOrNewline = /[\t\n\r]/g;
function stripTabAndNewline(value) {
  return value.replace(asciiTabOrNewline, "");
}
function urlHostnameOk(url, hostname) {
  hostname.lastIndex = 0;
  return hostname.test(url.hostname);
}
function urlProtocolOk(url, protocol) {
  protocol.lastIndex = 0;
  return protocol.test(url.protocol.endsWith(":") ? url.protocol.slice(0, -1) : url.protocol);
}
var $ZodURL = /* @__PURE__ */ $constructor("$ZodURL", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    try {
      const trimmed = payload.value.trim();
      const url = validateURL(trimmed, def);
      if (url === URL_BAD_FORMAT) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid URL format",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === URL_UNPARSEABLE) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          input: payload.value,
          inst,
          continue: !def.abort
        });
        return;
      }
      if (url === true) {
        payload.value = stripTabAndNewline(trimmed);
        return;
      }
      if (def.hostname && !urlHostnameOk(url, def.hostname)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid hostname",
          pattern: def.hostname.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      if (def.protocol && !urlProtocolOk(url, def.protocol)) {
        payload.issues.push({
          code: "invalid_format",
          format: "url",
          note: "Invalid protocol",
          pattern: def.protocol.source,
          input: payload.value,
          inst,
          continue: !def.abort
        });
      }
      payload.value = def.normalize ? url.href : stripTabAndNewline(trimmed);
      return;
    } catch (_) {
      payload.issues.push({
        code: "invalid_format",
        format: "url",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodEmoji = /* @__PURE__ */ $constructor("$ZodEmoji", (inst, def) => {
  def.pattern ?? (def.pattern = emoji());
  $ZodStringFormat.init(inst, def);
});
var $ZodNanoID = /* @__PURE__ */ $constructor("$ZodNanoID", (inst, def) => {
  if (def.length !== undefined && (!Number.isInteger(def.length) || def.length < 1))
    throw new Error(`Invalid nanoid length: ${def.length}`);
  def.pattern ?? (def.pattern = def.length === undefined ? nanoid : nanoidOfLength(def.length));
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID = /* @__PURE__ */ $constructor("$ZodCUID", (inst, def) => {
  def.pattern ?? (def.pattern = cuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodCUID2 = /* @__PURE__ */ $constructor("$ZodCUID2", (inst, def) => {
  def.pattern ?? (def.pattern = cuid2);
  $ZodStringFormat.init(inst, def);
});
var $ZodULID = /* @__PURE__ */ $constructor("$ZodULID", (inst, def) => {
  def.pattern ?? (def.pattern = ulid);
  $ZodStringFormat.init(inst, def);
});
var $ZodXID = /* @__PURE__ */ $constructor("$ZodXID", (inst, def) => {
  def.pattern ?? (def.pattern = xid);
  $ZodStringFormat.init(inst, def);
});
var $ZodKSUID = /* @__PURE__ */ $constructor("$ZodKSUID", (inst, def) => {
  def.pattern ?? (def.pattern = ksuid);
  $ZodStringFormat.init(inst, def);
});
var $ZodISODateTime = /* @__PURE__ */ $constructor("$ZodISODateTime", (inst, def) => {
  def.pattern ?? (def.pattern = datetime(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODate = /* @__PURE__ */ $constructor("$ZodISODate", (inst, def) => {
  def.pattern ?? (def.pattern = date);
  $ZodStringFormat.init(inst, def);
});
var $ZodISOTime = /* @__PURE__ */ $constructor("$ZodISOTime", (inst, def) => {
  def.pattern ?? (def.pattern = time(def));
  $ZodStringFormat.init(inst, def);
});
var $ZodISODuration = /* @__PURE__ */ $constructor("$ZodISODuration", (inst, def) => {
  def.pattern ?? (def.pattern = duration);
  $ZodStringFormat.init(inst, def);
});
var $ZodIPv4 = /* @__PURE__ */ $constructor("$ZodIPv4", (inst, def) => {
  def.pattern ?? (def.pattern = ipv4);
  $ZodStringFormat.init(inst, def);
});
var ipv6Alphabet = /^[0-9a-fA-F:.]+$/;
function isValidIPv6(value) {
  if (!ipv6Alphabet.test(value))
    return false;
  return canParseURL(`http://[${value}]`);
}
var $ZodIPv6 = /* @__PURE__ */ $constructor("$ZodIPv6", (inst, def) => {
  def.pattern ?? (def.pattern = ipv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidIPv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "ipv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
var $ZodCIDRv4 = /* @__PURE__ */ $constructor("$ZodCIDRv4", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv4);
  $ZodStringFormat.init(inst, def);
});
function isValidCIDRv6(value) {
  const parts = value.split("/");
  if (parts.length !== 2)
    return false;
  const [address, prefix] = parts;
  if (!prefix)
    return false;
  const prefixNum = Number(prefix);
  if (`${prefixNum}` !== prefix)
    return false;
  if (prefixNum < 0 || prefixNum > 128)
    return false;
  return isValidIPv6(address);
}
var $ZodCIDRv6 = /* @__PURE__ */ $constructor("$ZodCIDRv6", (inst, def) => {
  def.pattern ?? (def.pattern = cidrv6);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (!isValidCIDRv6(payload.value)) {
      payload.issues.push({
        code: "invalid_format",
        format: "cidrv6",
        input: payload.value,
        inst,
        continue: !def.abort
      });
    }
  };
});
function isValidBase64(data) {
  if (data === "")
    return true;
  if (/\s/.test(data))
    return false;
  if (data.length % 4 !== 0)
    return false;
  try {
    atob(data);
    return true;
  } catch {
    return false;
  }
}
var base64Charset = /^[0-9a-zA-Z+/]*={0,2}$/;
var $ZodBase64 = /* @__PURE__ */ $constructor("$ZodBase64", (inst, def) => {
  def.pattern ?? (def.pattern = base64Charset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var base64urlCharset = /^[A-Za-z0-9_-]*$/;
function isValidBase64URL(data) {
  if (!base64urlCharset.test(data))
    return false;
  const base64 = data.replace(/[-_]/g, (c) => c === "-" ? "+" : "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  return isValidBase64(padded);
}
var $ZodBase64URL = /* @__PURE__ */ $constructor("$ZodBase64URL", (inst, def) => {
  def.pattern ?? (def.pattern = base64urlCharset);
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidBase64URL(payload.value))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "base64url",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodE164 = /* @__PURE__ */ $constructor("$ZodE164", (inst, def) => {
  def.pattern ?? (def.pattern = e164);
  $ZodStringFormat.init(inst, def);
});
function isValidJWT(token, algorithm = null) {
  try {
    const tokensParts = token.split(".");
    if (tokensParts.length !== 3)
      return false;
    const [header] = tokensParts;
    if (!header)
      return false;
    const parsedHeader = JSON.parse(atob(header));
    if ("typ" in parsedHeader && parsedHeader?.typ !== "JWT")
      return false;
    if (!parsedHeader.alg)
      return false;
    if (algorithm && (!("alg" in parsedHeader) || parsedHeader.alg !== algorithm))
      return false;
    return true;
  } catch {
    return false;
  }
}
var $ZodJWT = /* @__PURE__ */ $constructor("$ZodJWT", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  inst._zod.check = (payload) => {
    if (isValidJWT(payload.value, def.alg))
      return;
    payload.issues.push({
      code: "invalid_format",
      format: "jwt",
      input: payload.value,
      inst,
      continue: !def.abort
    });
  };
});
var $ZodNumber = /* @__PURE__ */ $constructor("$ZodNumber", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = number;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Number(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "number" && !Number.isNaN(input) && Number.isFinite(input)) {
      return payload;
    }
    const received = typeof input === "number" ? Number.isNaN(input) ? "NaN" : !Number.isFinite(input) ? String(input) : undefined : undefined;
    payload.issues.push({
      expected: "number",
      code: "invalid_type",
      input,
      inst,
      ...received ? { received } : {}
    });
    return payload;
  };
});
var $ZodNumberFormat = /* @__PURE__ */ $constructor("$ZodNumberFormat", (inst, def) => {
  $ZodCheckNumberFormat.init(inst, def);
  $ZodNumber.init(inst, def);
});
var $ZodBoolean = /* @__PURE__ */ $constructor("$ZodBoolean", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = boolean;
  inst._zod.parse = (payload, _ctx) => {
    if (def.coerce)
      try {
        payload.value = Boolean(payload.value);
      } catch (_) {}
    const input = payload.value;
    if (typeof input === "boolean")
      return payload;
    payload.issues.push({
      expected: "boolean",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodNull = /* @__PURE__ */ $constructor("$ZodNull", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.pattern = _null;
  inst._zod.values = new Set([null]);
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (input === null)
      return payload;
    payload.issues.push({
      expected: "null",
      code: "invalid_type",
      input,
      inst
    });
    return payload;
  };
});
var $ZodUnknown = /* @__PURE__ */ $constructor("$ZodUnknown", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload) => payload;
});
var $ZodNever = /* @__PURE__ */ $constructor("$ZodNever", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _ctx) => {
    payload.issues.push({
      expected: "never",
      code: "invalid_type",
      input: payload.value,
      inst
    });
    return payload;
  };
});
function capSize(inst, size) {
  const caps = sizeCaps(inst._zod.def.checks);
  if (!caps.length)
    return;
  const cap = Math.min(...caps.map((c) => c[0]));
  const parse = inst._zod.parse;
  inst._zod.parse = (payload, ctx) => {
    const n = size(payload.value);
    if (n > cap && !ctx?.skipChecks && ctx?.direction !== "backward") {
      for (const [max, ch] of sizeCaps(inst._zod.def.checks)) {
        if (n > max && ch._zod.def.when(payload)) {
          const start = payload.issues.length;
          ch._zod.check(payload);
          payload.issues[start].continue = false;
          attachSchema(payload.issues, start, inst);
          return payload;
        }
      }
    }
    return parse(payload, ctx);
  };
}
var arraySize = (input) => Array.isArray(input) ? input.length : -1;
function handleArrayResult(result, final, index) {
  if (result.issues.length) {
    final.issues.push(...prefixIssues(index, result.issues));
  }
  final.value[index] = result.value;
}
var $ZodArray = /* @__PURE__ */ $constructor("$ZodArray", (inst, def) => {
  $ZodType.init(inst, def);
  const memo = globalConfig.memoizer;
  memo?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({
        expected: "array",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo ? memo.alloc(inst, payload, Array(input.length), ctx) : Array(input.length);
    const proms = [];
    const abortEarly = ctx?.abortEarly;
    for (let i = 0;i < input.length; i++) {
      const item = input[i];
      const result = def.element._zod.run({
        value: item,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        proms.push(result.then((result) => handleArrayResult(result, payload, i)));
      } else {
        handleArrayResult(result, payload, i);
        if (abortEarly && result.issues.length !== 0 && aborted(result))
          break;
      }
    }
    if (proms.length) {
      return Promise.all(proms).then(() => payload);
    }
    return payload;
  };
  capSize(inst, arraySize);
});
function handlePropertyResult(result, final, key, input, optin, optout) {
  const isPresent = key in input;
  const isOptionalOut = optout === "optional";
  if (!isPresent && isOptionalOut && optin === "optional") {
    return;
  }
  if (result.issues.length) {
    if (optin !== undefined && isOptionalOut && !isPresent) {
      return;
    }
    final.issues.push(...prefixIssues(key, result.issues));
  }
  if (!isPresent && optin === undefined) {
    if (!result.issues.length) {
      final.issues.push({
        code: "invalid_type",
        expected: "nonoptional",
        input: undefined,
        path: [key]
      });
    }
    return;
  }
  if (result.value === undefined) {
    if (isPresent || optin === "defaulted" && !isOptionalOut) {
      final.value[key] = undefined;
    }
  } else {
    final.value[key] = result.value;
  }
}
var NO_SYMBOL_KEYS = [];
function normalizeDef(def) {
  const keys = Object.keys(def.shape);
  const ownSymbols = Object.getOwnPropertySymbols(def.shape);
  const symbolKeys = ownSymbols.length ? ownSymbols : NO_SYMBOL_KEYS;
  const allKeys = symbolKeys.length ? [...keys, ...symbolKeys] : keys;
  for (const k of allKeys) {
    if (!def.shape?.[k]?._zod?.traits?.has("$ZodType")) {
      throw new Error(`Invalid element at key "${String(k)}": expected a Zod schema`);
    }
  }
  const okeys = optionalKeys(def.shape);
  return {
    ...def,
    allKeys,
    symbolKeys,
    keySet: new Set(keys),
    numKeys: keys.length,
    optionalKeys: new Set(okeys)
  };
}
function handleCatchall(proms, input, payload, ctx, def, inst, abortEarly) {
  const unrecognized = [];
  const keySet = def.keySet;
  const _catchall = def.catchall._zod;
  const t = _catchall.def.type;
  const optin = _catchall.optin;
  const optout = _catchall.optout;
  let seen = 0;
  for (const key in input) {
    if (abortEarly && payload.issues.length !== seen) {
      if (aborted(payload, seen))
        break;
      seen = payload.issues.length;
    }
    if (keySet.has(key))
      continue;
    if (key === "__proto__") {
      if (t === "never")
        unrecognized.push(key);
      continue;
    }
    if (t === "never") {
      unrecognized.push(key);
      continue;
    }
    const r = _catchall.run({ value: input[key], issues: [] }, ctx);
    if (r instanceof Promise) {
      proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
    } else {
      handlePropertyResult(r, payload, key, input, optin, optout);
    }
  }
  if (unrecognized.length) {
    payload.issues.push({
      code: "unrecognized_keys",
      keys: unrecognized,
      input,
      inst,
      continue: true
    });
  }
  if (!proms.length)
    return payload;
  return Promise.all(proms).then(() => {
    return payload;
  });
}
var $ZodObject = /* @__PURE__ */ $constructor("$ZodObject", (inst, def) => {
  $ZodType.init(inst, def);
  const desc = Object.getOwnPropertyDescriptor(def, "shape");
  const sh = desc?.get ? desc.get.raw : def.shape ?? {};
  if (sh) {
    const get = () => {
      const newSh = { ...sh };
      Object.defineProperty(def, "shape", { value: newSh });
      get.raw = newSh;
      return newSh;
    };
    get.raw = sh;
    Object.defineProperty(def, "shape", { get });
  }
  const _normalized = cached(() => normalizeDef(def));
  defineLazyInternal(inst, "propValues", (zod) => {
    const shape = zod.def.shape;
    const propValues = {};
    for (const key in shape) {
      const field = shape[key]._zod;
      if (field.values) {
        if (!Object.prototype.hasOwnProperty.call(propValues, key)) {
          assignProp(propValues, key, new Set);
        }
        for (const v of field.values)
          propValues[key].add(v);
        if (field.optin !== undefined)
          propValues[key].add(undefined);
      }
    }
    return propValues;
  });
  const isObject2 = isObject;
  const catchall = def.catchall;
  let value;
  const memo = globalConfig.memoizer;
  memo?.attach(inst);
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    payload.value = memo ? memo.alloc(inst, payload, {}, ctx) : {};
    const proms = [];
    const shape = value.shape;
    const abortEarly = ctx?.abortEarly;
    let seen = payload.issues.length;
    for (const key of value.allKeys) {
      if (abortEarly && payload.issues.length !== seen) {
        if (aborted(payload, seen))
          break;
        seen = payload.issues.length;
      }
      if (key === "__proto__")
        continue;
      const el = shape[key];
      const optin = el._zod.optin;
      const optout = el._zod.optout;
      const r = el._zod.run({ value: input[key], issues: [] }, ctx);
      if (r instanceof Promise) {
        proms.push(r.then((r) => handlePropertyResult(r, payload, key, input, optin, optout)));
      } else {
        handlePropertyResult(r, payload, key, input, optin, optout);
      }
    }
    if (!catchall) {
      return proms.length ? Promise.all(proms).then(() => payload) : payload;
    }
    return handleCatchall(proms, input, payload, ctx, _normalized.value, inst, abortEarly === true);
  };
});
var $ZodObjectJIT = /* @__PURE__ */ $constructor("$ZodObjectJIT", (inst, def) => {
  $ZodObject.init(inst, def);
  const superParse = inst._zod.parse;
  const _normalized = cached(() => normalizeDef(def));
  const memo = globalConfig.memoizer;
  const generateFastpass = (shape) => {
    const normalized = _normalized.value;
    const syms = normalized.symbolKeys;
    const doc = new Doc(["payload", "ctx"], { shape, inst, memo, syms });
    const parseStr = (k) => `shape[${k}]._zod.run({ value: input[${k}], issues: [] }, ctx)`;
    const prefixStr = (id, k) => `
          let ${id}_ab = false;
          for (let i = 0; i < ${id}.issues.length; i++) {
            const iss = ${id}.issues[i];
            iss.path = iss.path ? [${k}, ...iss.path] : [${k}];
            payload.issues.push(iss);
            if (iss.continue !== true) ${id}_ab = true;
          }
          if (${id}_ab && ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }`;
    doc.write(`const input = payload.value;`);
    const ids = Object.create(null);
    let counter = 0;
    for (const key of normalized.allKeys) {
      ids[key] = `key_${counter++}`;
    }
    doc.write(memo ? `const newResult = memo.alloc(inst, payload, {}, ctx);` : `const newResult = {};`);
    for (const key of normalized.allKeys) {
      if (key === "__proto__")
        continue;
      const id = ids[key];
      const k = typeof key === "symbol" ? `syms[${syms.indexOf(key)}]` : esc(key);
      const isPresent = `${k} in input`;
      const schema = shape[key];
      const optin = schema?._zod?.optin;
      const isOptionalIn = optin !== undefined;
      const isOptionalOut = schema?._zod?.optout === "optional";
      doc.write(`const ${id} = ${parseStr(k)};`);
      if (isOptionalIn && isOptionalOut) {
        const assign = optin === "optional" ? `${id}_present` : `${id}.value !== undefined || ${id}_present`;
        doc.write(`
        const ${id}_present = ${isPresent};
        if (!${id}.issues.length || ${id}_present) {
          if (${id}.issues.length) {${prefixStr(id, k)}
          }

          if (${assign}) {
            newResult[${k}] = ${id}.value;
          }
        }

      `);
      } else if (!isOptionalIn) {
        doc.write(`
        const ${id}_present = ${isPresent};
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
        if (!${id}_present && !${id}.issues.length) {
          payload.issues.push({
            code: "invalid_type",
            expected: "nonoptional",
            input: undefined,
            path: [${k}]
          });
          if (ctx && ctx.abortEarly) {
            payload.value = newResult;
            return payload;
          }
        }

        if (${id}_present) {
          newResult[${k}] = ${id}.value;
        }

      `);
      } else {
        doc.write(`
        if (${id}.issues.length) {${prefixStr(id, k)}
        }
      `);
        if (optin === "defaulted") {
          doc.write(`newResult[${k}] = ${id}.value;`);
        } else {
          doc.write(`
        if (${id}.value !== undefined || ${isPresent}) {
          newResult[${k}] = ${id}.value;
        }
      `);
        }
      }
    }
    doc.write(`payload.value = newResult;`);
    doc.write(`return payload;`);
    return doc.compile();
  };
  let fastpass;
  const isObject2 = isObject;
  const jit = !globalConfig.jitless;
  const allowsEval2 = allowsEval;
  const fastEnabled = jit && allowsEval2.value;
  const catchall = def.catchall;
  let value;
  inst._zod.parse = (payload, ctx) => {
    value ?? (value = _normalized.value);
    const input = payload.value;
    if (!isObject2(input)) {
      payload.issues.push({
        expected: "object",
        code: "invalid_type",
        input,
        inst
      });
      return payload;
    }
    if (jit && fastEnabled && ctx?.async === false && ctx.jitless !== true) {
      if (!fastpass)
        fastpass = generateFastpass(def.shape);
      payload = fastpass(payload, ctx);
      if (!catchall)
        return payload;
      return handleCatchall([], input, payload, ctx, value, inst, ctx?.abortEarly === true);
    }
    return superParse(payload, ctx);
  };
});
function handleUnionResults(results, final, inst, ctx) {
  for (const result of results) {
    if (result.issues.length === 0) {
      final.value = result.value;
      return final;
    }
  }
  const nonaborted = results.filter((r) => !aborted(r));
  if (nonaborted.length === 1) {
    final.value = nonaborted[0].value;
    return nonaborted[0];
  }
  final.issues.push({
    code: "invalid_union",
    input: final.value,
    inst,
    errors: results.map((result) => result.issues.map((iss) => finalizeIssue(iss, ctx, config())))
  });
  return final;
}
var $ZodUnion = /* @__PURE__ */ $constructor("$ZodUnion", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.options.some((o) => o._zod.optin === "defaulted") ? "defaulted" : zod.def.options.some((o) => o._zod.optin !== undefined) ? "optional" : undefined);
  defineLazyInternal(inst, "optout", (zod) => zod.def.options.some((o) => o._zod.optout === "optional") ? "optional" : undefined);
  defineLazyInternal(inst, "values", (zod) => {
    if (zod.def.options.every((o) => o._zod.values)) {
      return new Set(zod.def.options.flatMap((option) => Array.from(option._zod.values)));
    }
    return;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    if (zod.def.options.every((o) => o._zod.pattern)) {
      const patterns = zod.def.options.map((o) => o._zod.pattern);
      return new RegExp(`^(${patterns.map((p) => cleanRegex(p.source)).join("|")})$`);
    }
    return;
  });
  const first = def.options.length === 1 ? def.options[0]._zod.run : null;
  inst._zod.parse = (payload, ctx) => {
    if (first) {
      return first(payload, ctx);
    }
    let async = false;
    const results = [];
    for (const option of def.options) {
      const result = option._zod.run({
        value: payload.value,
        issues: []
      }, ctx);
      if (result instanceof Promise) {
        results.push(result);
        async = true;
      } else {
        if (result.issues.length === 0)
          return result;
        results.push(result);
      }
    }
    if (!async)
      return handleUnionResults(results, payload, inst, ctx);
    return Promise.all(results).then((results) => {
      return handleUnionResults(results, payload, inst, ctx);
    });
  };
});
var $ZodIntersection = /* @__PURE__ */ $constructor("$ZodIntersection", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, ctx) => {
    const input = payload.value;
    const left = def.left._zod.run({ value: input, issues: [] }, ctx);
    const right = def.right._zod.run({ value: input, issues: [] }, ctx);
    const async = left instanceof Promise || right instanceof Promise;
    if (async) {
      return Promise.all([left, right]).then(([left, right]) => {
        return handleIntersectionResults(payload, left, right);
      });
    }
    return handleIntersectionResults(payload, left, right);
  };
});
function mergeValues(a, b) {
  if (a === b) {
    return { valid: true, data: a };
  }
  if (a instanceof Date && b instanceof Date && +a === +b) {
    return { valid: true, data: a };
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const bKeys = Object.keys(b);
    const sharedKeys = Object.keys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    if (Object.prototype.hasOwnProperty.call(newObj, "__proto__"))
      delete newObj.__proto__;
    for (const key of sharedKeys) {
      if (key === "__proto__")
        continue;
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [key, ...sharedValue.mergeErrorPath]
        };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return { valid: false, mergeErrorPath: [] };
    }
    const newArray = [];
    for (let index = 0;index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return {
          valid: false,
          mergeErrorPath: [index, ...sharedValue.mergeErrorPath]
        };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  }
  return { valid: false, mergeErrorPath: [] };
}
function handleIntersectionResults(result, left, right) {
  const unrecKeys = new Map;
  let unrecIssue;
  const keyIssues = new Map;
  const collect = (iss, side) => {
    let keys;
    if (iss.code === "unrecognized_keys" && !iss.path?.length) {
      unrecIssue ?? (unrecIssue = iss);
      keys = iss.keys;
    } else if (iss.code === "invalid_key" && iss.origin === "record" && iss.path?.length === 1) {
      const k = String(iss.path[0]);
      if (!keyIssues.has(k))
        keyIssues.set(k, iss);
      keys = [k];
    } else {
      return false;
    }
    for (const k of keys) {
      if (!unrecKeys.has(k))
        unrecKeys.set(k, {});
      unrecKeys.get(k)[side] = true;
    }
    return true;
  };
  for (const iss of left.issues) {
    if (!collect(iss, "l"))
      result.issues.push(iss);
  }
  for (const iss of right.issues) {
    if (!collect(iss, "r"))
      result.issues.push(iss);
  }
  const bothKeys = [...unrecKeys].filter(([, f]) => f.l && f.r).map(([k]) => k);
  if (bothKeys.length) {
    const aggregated = unrecIssue ? bothKeys.filter((k) => unrecIssue.keys.includes(k)) : [];
    if (aggregated.length)
      result.issues.push({ ...unrecIssue, keys: aggregated });
    for (const k of bothKeys) {
      if (!aggregated.includes(k) && keyIssues.has(k))
        result.issues.push(keyIssues.get(k));
    }
  }
  const merged = mergeValues(left.value, right.value);
  if (!merged.valid) {
    if (aborted(result))
      return result;
    throw new Error(`Unmergable intersection. Error path: ` + `${JSON.stringify(merged.mergeErrorPath)}`);
  }
  result.value = merged.data;
  return result;
}
var $ZodEnum = /* @__PURE__ */ $constructor("$ZodEnum", (inst, def) => {
  $ZodType.init(inst, def);
  const values = getEnumValues(def.entries);
  const valuesSet = new Set(values);
  inst._zod.values = valuesSet;
  defineLazyInternal(inst, "pattern", (zod) => {
    const patternValues = getEnumValues(zod.def.entries).filter((k) => propertyKeyTypes.has(typeof k));
    return new RegExp(patternValues.length ? `^(${patternValues.map((o) => escapeRegex(o.toString())).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (valuesSet.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodLiteral = /* @__PURE__ */ $constructor("$ZodLiteral", (inst, def) => {
  $ZodType.init(inst, def);
  const values = new Set(def.values);
  inst._zod.values = values;
  defineLazyInternal(inst, "pattern", (zod) => {
    const vals = zod.def.values;
    return new RegExp(vals.length ? `^(${vals.map((o) => typeof o === "string" ? escapeRegex(o) : o ? escapeRegex(o.toString()) : String(o)).join("|")})$` : "^[^\\s\\S]$");
  });
  inst._zod.parse = (payload, _ctx) => {
    const input = payload.value;
    if (values.has(input)) {
      return payload;
    }
    payload.issues.push({
      code: "invalid_value",
      values: def.values,
      input,
      inst
    });
    return payload;
  };
});
var $ZodTransform = /* @__PURE__ */ $constructor("$ZodTransform", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "optional";
  globalConfig.memoizer?.guard(inst);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    const _out = def.transform(payload.value, payload);
    if (ctx.async) {
      const output = _out instanceof Promise ? _out : Promise.resolve(_out);
      return output.then((output) => {
        payload.value = output;
        return payload;
      });
    }
    if (_out instanceof Promise) {
      throw new $ZodAsyncError;
    }
    payload.value = _out;
    return payload;
  };
});
function handleOptionalResult(payload, result) {
  payload.value = result.issues.length ? undefined : result.value;
  return payload;
}
var $ZodOptional = /* @__PURE__ */ $constructor("$ZodOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  inst._zod.optout = "optional";
  defineLazyInternal(inst, "values", (zod) => {
    const values = zod.def.innerType._zod.values;
    return values ? new Set([...values, undefined]) : undefined;
  });
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)})?$`) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === undefined) {
      if (def.innerType._zod.optin !== "defaulted")
        return payload;
      const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
      if (result instanceof Promise)
        return result.then((result) => handleOptionalResult(payload, result));
      return handleOptionalResult(payload, result);
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodExactOptional = /* @__PURE__ */ $constructor("$ZodExactOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "pattern", (zod) => zod.def.innerType._zod.pattern);
  inst._zod.parse = (payload, ctx) => {
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNullable = /* @__PURE__ */ $constructor("$ZodNullable", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "pattern", (zod) => {
    const pattern = zod.def.innerType._zod.pattern;
    return pattern ? new RegExp(`^(${cleanRegex(pattern.source)}|null)$`) : undefined;
  });
  defineLazyInternal(inst, "values", (zod) => {
    return zod.def.innerType._zod.values ? new Set([...zod.def.innerType._zod.values, null]) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    if (payload.value === null)
      return payload;
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodDefault = /* @__PURE__ */ $constructor("$ZodDefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
      return payload;
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleDefaultResult(result, def));
    }
    return handleDefaultResult(result, def);
  };
});
function handleDefaultResult(payload, def) {
  if (payload.value === undefined) {
    payload.value = def.defaultValue;
  }
  return payload;
}
var $ZodPrefault = /* @__PURE__ */ $constructor("$ZodPrefault", (inst, def) => {
  $ZodType.init(inst, def);
  inst._zod.optin = "defaulted";
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    if (payload.value === undefined) {
      payload.value = def.defaultValue;
    }
    return def.innerType._zod.run(payload, ctx);
  };
});
var $ZodNonOptional = /* @__PURE__ */ $constructor("$ZodNonOptional", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => {
    const v = zod.def.innerType._zod.values;
    return v ? new Set([...v].filter((x) => x !== undefined)) : undefined;
  });
  inst._zod.parse = (payload, ctx) => {
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleNonOptionalResult(result, inst));
    }
    return handleNonOptionalResult(result, inst);
  };
});
function handleNonOptionalResult(payload, inst) {
  if (!payload.issues.length && payload.value === undefined) {
    payload.issues.push({
      code: "invalid_type",
      expected: "nonoptional",
      input: payload.value,
      inst
    });
  }
  return payload;
}
function handleCatchResult(payload, result, def, ctx) {
  if (!result.issues.length) {
    payload.value = result.value;
    if (result.memo)
      payload.memo = true;
    return payload;
  }
  payload.value = def.catchValue({
    ...result,
    value: payload.value,
    error: {
      issues: result.issues.map((iss) => finalizeIssue(iss, ctx, config()))
    },
    input: payload.value
  });
  return payload;
}
var $ZodCatch = /* @__PURE__ */ $constructor("$ZodCatch", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType._zod.optin === "defaulted" ? "defaulted" : "optional");
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType._zod.optout);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run({ value: payload.value, issues: [] }, ctx);
    if (result instanceof Promise) {
      return result.then((result) => handleCatchResult(payload, result, def, ctx));
    }
    return handleCatchResult(payload, result, def, ctx);
  };
});
var $ZodPipe = /* @__PURE__ */ $constructor("$ZodPipe", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "values", (zod) => zod.def.in._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.in._zod.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.out._zod.optout);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.in._zod.propValues);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      const right = def.out._zod.run(payload, ctx);
      if (right instanceof Promise) {
        return right.then((right) => handlePipeResult(right, def.in, ctx));
      }
      return handlePipeResult(right, def.in, ctx);
    }
    const left = def.in._zod.run(payload, ctx);
    if (left instanceof Promise) {
      return left.then((left) => handlePipeResult(left, def.out, ctx));
    }
    return handlePipeResult(left, def.out, ctx);
  };
});
function handlePipeResult(left, next, ctx) {
  if (left.issues.some((iss) => iss.code !== "unrecognized_keys")) {
    left.aborted = true;
    return left;
  }
  return next._zod.run({ value: left.value, issues: left.issues }, ctx);
}
var $ZodReadonly = /* @__PURE__ */ $constructor("$ZodReadonly", (inst, def) => {
  $ZodType.init(inst, def);
  defineLazyInternal(inst, "propValues", (zod) => zod.def.innerType._zod.propValues);
  defineLazyInternal(inst, "values", (zod) => zod.def.innerType._zod.values);
  defineLazyInternal(inst, "optin", (zod) => zod.def.innerType?._zod?.optin);
  defineLazyInternal(inst, "optout", (zod) => zod.def.innerType?._zod?.optout);
  inst._zod.parse = (payload, ctx) => {
    if (ctx.direction === "backward") {
      return def.innerType._zod.run(payload, ctx);
    }
    const result = def.innerType._zod.run(payload, ctx);
    if (result instanceof Promise) {
      return result.then(handleReadonlyResult);
    }
    return handleReadonlyResult(result);
  };
});
function handleReadonlyResult(payload) {
  if (!payload.memo)
    payload.value = Object.freeze(payload.value);
  return payload;
}
var $ZodCustom = /* @__PURE__ */ $constructor("$ZodCustom", (inst, def) => {
  $ZodCheck.init(inst, def);
  $ZodType.init(inst, def);
  inst._zod.parse = (payload, _) => {
    return payload;
  };
  inst._zod.check = (payload) => {
    const input = payload.value;
    const r = def.fn(input);
    if (r instanceof Promise) {
      return r.then((r) => handleRefineResult(r, payload, input, inst));
    }
    handleRefineResult(r, payload, input, inst);
    return;
  };
});
function handleRefineResult(result, payload, input, inst) {
  if (!result) {
    const _iss = {
      code: "custom",
      input,
      inst,
      path: [...inst._zod.def.path ?? []],
      continue: !inst._zod.def.abort
    };
    if (inst._zod.def.params)
      _iss.params = inst._zod.def.params;
    payload.issues.push(issue(_iss));
  }
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/memoizer.js
class $ZodCyclicError extends Error {
  constructor() {
    super(`Cannot parse a reference cycle that closes through a transform`);
    this.name = "ZodCyclicError";
  }
}
var STATE = "~memo";
var NO_ISSUES = [];
function isRef(value) {
  return value !== null && typeof value === "object";
}
function cloneIssues(issues) {
  return issues.map((iss) => iss.path ? { ...iss, path: iss.path.slice() } : { ...iss });
}
var recursive = /* @__PURE__ */ new WeakMap;
var NONE = 0;
var ASSUMED = 1;
var PROVEN = 2;
function isRecursive(inst, stack, resolve) {
  const cached = recursive.get(inst);
  if (cached !== undefined)
    return cached ? PROVEN : NONE;
  if (stack.has(inst))
    return PROVEN;
  stack.add(inst);
  let result = NONE;
  const check = (child) => {
    if (result !== PROVEN && child?._zod) {
      const answer = isRecursive(child, stack, resolve);
      if (answer > result)
        result = answer;
    }
  };
  const shape = (sh, spread) => {
    let answer = NONE;
    for (const key of Reflect.ownKeys(sh)) {
      const desc = Object.getOwnPropertyDescriptor(sh, key);
      if (spread && !desc.enumerable)
        continue;
      const child = desc.get ? ASSUMED : desc.value?._zod ? isRecursive(desc.value, stack, resolve) : NONE;
      if (child > answer)
        answer = child;
    }
    return answer;
  };
  const merge = (answer) => {
    if (answer > result)
      result = answer;
  };
  const def = inst._zod.def;
  const kind = def.type;
  switch (kind) {
    case "object": {
      const raw = rawShape(def);
      merge(raw ? shape(raw, true) : ASSUMED);
      check(def.catchall);
      break;
    }
    case "array":
      check(def.element);
      break;
    case "tuple":
      for (const el of def.items)
        check(el);
      check(def.rest);
      break;
    case "record":
    case "map":
      check(def.keyType);
      check(def.valueType);
      break;
    case "set":
      check(def.valueType);
      break;
    case "union":
      for (const el of def.options)
        check(el);
      break;
    case "intersection":
      check(def.left);
      check(def.right);
      break;
    case "optional":
    case "nullable":
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
    case "nonoptional":
    case "promise":
    case "success":
      check(def.innerType);
      break;
    case "pipe":
      check(def.in);
      check(def.out);
      break;
    case "function":
      check(def.input);
      check(def.output);
      break;
    case "lazy": {
      const inner = def._cachedInner ?? (resolve ? inst._zod.innerType : undefined);
      merge(inner ? isRecursive(inner, stack, false) : ASSUMED);
      break;
    }
    case "template_literal":
    case "string":
    case "number":
    case "int":
    case "boolean":
    case "bigint":
    case "symbol":
    case "undefined":
    case "null":
    case "void":
    case "never":
    case "any":
    case "unknown":
    case "date":
    case "nan":
    case "enum":
    case "literal":
    case "file":
    case "transform":
    case "custom":
      break;
    default: {
      for (const key in def) {
        const desc = Object.getOwnPropertyDescriptor(def, key);
        if (!desc || desc.get)
          continue;
        const value = desc.value;
        if (!value || typeof value !== "object")
          continue;
        if (value._zod)
          check(value);
        else if (Array.isArray(value))
          for (const el of value)
            check(el);
      }
    }
  }
  stack.delete(inst);
  return settle(inst, result);
}
function settle(inst, answer) {
  if (answer !== ASSUMED)
    recursive.set(inst, answer === PROVEN);
  return answer;
}
function bucketFor(state, inst) {
  let bucket = state.buckets.get(inst);
  if (!bucket) {
    bucket = new WeakMap;
    state.buckets.set(inst, bucket);
  }
  return bucket;
}
var handoff;
var open = [];
var memo = {
  alloc(_inst, payload, empty) {
    const bucket = handoff;
    if (!bucket)
      return empty;
    handoff = undefined;
    const entry = { value: empty, issues: null };
    bucket.set(payload.value, entry);
    open.push(entry);
    return empty;
  },
  guard(inst) {
    var _a;
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (ctx.direction !== "backward" && isBackEdge(ctx, payload.value))
          throw new $ZodCyclicError;
        return base(payload, ctx);
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  },
  attach(inst) {
    var _a;
    let isRecursiveInst;
    let rechecked = false;
    let lastCtx;
    let lastBucket;
    (_a = inst._zod).deferred ?? (_a.deferred = []);
    inst._zod.deferred.push(() => {
      const base = inst._zod.parse;
      const wrapped = (payload, ctx) => {
        if (isRecursiveInst === undefined) {
          const walked = isRecursive(inst, new Set, false);
          if (walked === NONE) {
            inst._zod.parse = base;
            if (inst._zod.run === wrapped)
              inst._zod.run = base;
            return base(payload, ctx);
          }
          if (walked === PROVEN || rechecked)
            isRecursiveInst = true;
          else
            rechecked = true;
        }
        const input = payload.value;
        if (!isRef(input))
          return base(payload, ctx);
        let state = ctx[STATE];
        if (!state) {
          state = { buckets: new WeakMap, backEdges: undefined };
          ctx[STATE] = state;
        }
        let bucket;
        if (lastCtx === ctx) {
          bucket = lastBucket;
        } else {
          bucket = bucketFor(state, inst);
          lastCtx = ctx;
          lastBucket = bucket;
        }
        const hit = bucket.get(input);
        if (hit) {
          payload.value = hit.value;
          if (hit.issues) {
            if (hit.issues.length)
              payload.issues.push(...cloneIssues(hit.issues));
          } else {
            payload.memo = true;
            state.backEdges ?? (state.backEdges = new WeakSet);
            state.backEdges.add(hit.value);
          }
          return payload;
        }
        handoff = bucket;
        const depth = open.length;
        const result = base(payload, ctx);
        handoff = undefined;
        const entry = open.length > depth ? open.pop() : undefined;
        if (result instanceof Promise) {
          return result.then((r) => {
            if (entry)
              entry.issues = r.issues.length ? cloneIssues(r.issues) : NO_ISSUES;
            return r;
          });
        }
        if (entry)
          entry.issues = result.issues.length ? cloneIssues(result.issues) : NO_ISSUES;
        return result;
      };
      inst._zod.parse = wrapped;
      if (inst._zod.run === base)
        inst._zod.run = wrapped;
    });
  }
};
function memoizer() {
  return memo;
}
function isBackEdge(ctx, value) {
  const backEdges = ctx[STATE]?.backEdges;
  return backEdges !== undefined && isRef(value) && backEdges.has(value);
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/locales/en.js
var error = () => {
  const Sizable = {
    string: { unit: "characters", verb: "to have" },
    file: { unit: "bytes", verb: "to have" },
    array: { unit: "items", verb: "to have" },
    set: { unit: "items", verb: "to have" },
    map: { unit: "entries", verb: "to have" }
  };
  function getSizing(origin) {
    return Sizable[origin] ?? null;
  }
  const FormatDictionary = {
    regex: "input",
    email: "email address",
    url: "URL",
    emoji: "emoji",
    uuid: "UUID",
    uuidv4: "UUIDv4",
    uuidv6: "UUIDv6",
    nanoid: "nanoid",
    guid: "GUID",
    cuid: "cuid",
    cuid2: "cuid2",
    ulid: "ULID",
    xid: "XID",
    ksuid: "KSUID",
    datetime: "ISO datetime",
    date: "ISO date",
    time: "ISO time",
    duration: "ISO duration",
    ipv4: "IPv4 address",
    ipv6: "IPv6 address",
    mac: "MAC address",
    cidrv4: "IPv4 range",
    cidrv6: "IPv6 range",
    base64: "base64-encoded string",
    base64url: "base64url-encoded string",
    json_string: "JSON string",
    e164: "E.164 number",
    currency_code: "currency code",
    credit_card: "credit card number",
    iban: "IBAN",
    jwt: "JWT",
    template_literal: "input"
  };
  const TypeDictionary = {
    nan: "NaN"
  };
  function getTypeName(type, input) {
    if (type === "number" && typeof input === "number" && !Number.isFinite(input)) {
      return String(input);
    }
    return TypeDictionary[type] ?? type;
  }
  return (issue) => {
    switch (issue.code) {
      case "invalid_type": {
        const expected = getTypeName(issue.expected);
        const receivedType = parsedType(issue.input);
        const received = getTypeName(receivedType, issue.input);
        return `Invalid input: expected ${expected}, received ${received}`;
      }
      case "invalid_value":
        if (issue.values.length === 1)
          return `Invalid input: expected ${stringifyPrimitive(issue.values[0])}`;
        return `Invalid option: expected one of ${joinValues(issue.values, "|")}`;
      case "too_big": {
        const adj = issue.exact ? "exactly " : issue.inclusive ? "<=" : "<";
        const sizing = getSizing(issue.origin);
        if (sizing)
          return `Too big: expected ${issue.origin ?? "value"} to have ${adj}${issue.maximum.toString()} ${sizing.unit ?? "elements"}`;
        return `Too big: expected ${issue.origin ?? "value"} to be ${adj}${issue.maximum.toString()}`;
      }
      case "too_small": {
        const adj = issue.exact ? "exactly " : issue.inclusive ? ">=" : ">";
        const sizing = getSizing(issue.origin);
        if (sizing) {
          return `Too small: expected ${issue.origin} to have ${adj}${issue.minimum.toString()} ${sizing.unit}`;
        }
        return `Too small: expected ${issue.origin} to be ${adj}${issue.minimum.toString()}`;
      }
      case "invalid_format": {
        const _issue = issue;
        if (_issue.format === "starts_with") {
          return `Invalid string: must start with "${_issue.prefix}"`;
        }
        if (_issue.format === "ends_with")
          return `Invalid string: must end with "${_issue.suffix}"`;
        if (_issue.format === "includes")
          return `Invalid string: must include "${_issue.includes}"`;
        if (_issue.format === "regex")
          return `Invalid string: must match pattern ${_issue.pattern}`;
        return `Invalid ${FormatDictionary[_issue.format] ?? issue.format}`;
      }
      case "not_multiple_of":
        return `Invalid number: must be a multiple of ${issue.divisor}`;
      case "unrecognized_keys":
        return `Unrecognized key${issue.keys.length > 1 ? "s" : ""}: ${joinValues(issue.keys, ", ")}`;
      case "invalid_key":
        return `Invalid key in ${issue.origin}`;
      case "invalid_union":
        if (issue.options && Array.isArray(issue.options) && issue.options.length > 0) {
          const opts = issue.options.map((o) => `'${o}'`).join(" | ");
          return `Invalid discriminator value. Expected ${opts}`;
        }
        if (issue.inclusive === false) {
          return "Invalid input: more than one option matched";
        }
        return "Invalid input";
      case "invalid_element":
        return `Invalid value in ${issue.origin}`;
      default:
        return `Invalid input`;
    }
  };
};
function en_default() {
  return {
    localeError: error()
  };
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/registries.js
var _a2;
class $ZodRegistry {
  constructor() {
    this._map = new WeakMap;
    this._idmap = new Map;
  }
  add(schema, ..._meta) {
    const meta = _meta[0];
    this._map.set(schema, meta);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.set(meta.id, schema);
    }
    return this;
  }
  clear() {
    this._map = new WeakMap;
    this._idmap = new Map;
    return this;
  }
  remove(schema) {
    const meta = this._map.get(schema);
    if (meta && typeof meta === "object" && "id" in meta) {
      this._idmap.delete(meta.id);
    }
    this._map.delete(schema);
    return this;
  }
  get(schema) {
    const p = schema._zod.parent;
    if (p) {
      const pm = { ...this.get(p) ?? {} };
      delete pm.id;
      const f = { ...pm, ...this._map.get(schema) };
      return Object.keys(f).length ? f : undefined;
    }
    return this._map.get(schema);
  }
  has(schema) {
    return this._map.has(schema);
  }
}
function registry() {
  return new $ZodRegistry;
}
(_a2 = globalThis).__zod_globalRegistry ?? (_a2.__zod_globalRegistry = registry());
var globalRegistry = globalThis.__zod_globalRegistry;
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/api.js
function snapshotChecks(def) {
  if (def.checks)
    def.checks = [...def.checks];
  return def;
}
function _string(Class, params) {
  return new Class(snapshotChecks({ type: "string", ...normalizeParams(params) }));
}
function _email(Class, params) {
  return new Class({
    type: "string",
    format: "email",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _guid(Class, params) {
  return new Class({
    type: "string",
    format: "guid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuid(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _uuidv4(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v4",
    ...normalizeParams(params)
  });
}
function _uuidv6(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v6",
    ...normalizeParams(params)
  });
}
function _uuidv7(Class, params) {
  return new Class({
    type: "string",
    format: "uuid",
    check: "string_format",
    abort: false,
    version: "v7",
    ...normalizeParams(params)
  });
}
function _url(Class, params) {
  return new Class({
    type: "string",
    format: "url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _emoji2(Class, params) {
  return new Class({
    type: "string",
    format: "emoji",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _nanoid(Class, params) {
  return new Class({
    type: "string",
    format: "nanoid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid(Class, params) {
  return new Class({
    type: "string",
    format: "cuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cuid2(Class, params) {
  return new Class({
    type: "string",
    format: "cuid2",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ulid(Class, params) {
  return new Class({
    type: "string",
    format: "ulid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _xid(Class, params) {
  return new Class({
    type: "string",
    format: "xid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ksuid(Class, params) {
  return new Class({
    type: "string",
    format: "ksuid",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv4(Class, params) {
  return new Class({
    type: "string",
    format: "ipv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _ipv6(Class, params) {
  return new Class({
    type: "string",
    format: "ipv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv4(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv4",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _cidrv6(Class, params) {
  return new Class({
    type: "string",
    format: "cidrv6",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64(Class, params) {
  return new Class({
    type: "string",
    format: "base64",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _base64url(Class, params) {
  return new Class({
    type: "string",
    format: "base64url",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _e164(Class, params) {
  return new Class({
    type: "string",
    format: "e164",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _jwt(Class, params) {
  return new Class({
    type: "string",
    format: "jwt",
    check: "string_format",
    abort: false,
    ...normalizeParams(params)
  });
}
function _isoDateTime(Class, params) {
  return new Class({
    type: "string",
    format: "datetime",
    check: "string_format",
    offset: false,
    local: false,
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDate(Class, params) {
  return new Class({
    type: "string",
    format: "date",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _isoTime(Class, params) {
  return new Class({
    type: "string",
    format: "time",
    check: "string_format",
    precision: null,
    ...normalizeParams(params)
  });
}
function _isoDuration(Class, params) {
  return new Class({
    type: "string",
    format: "duration",
    check: "string_format",
    ...normalizeParams(params)
  });
}
function _number(Class, params) {
  return new Class(snapshotChecks({ type: "number", checks: [], ...normalizeParams(params) }));
}
function _int(Class, params) {
  return new Class({
    type: "number",
    check: "number_format",
    abort: false,
    format: "safeint",
    ...normalizeParams(params)
  });
}
function _boolean(Class, params) {
  return new Class({
    type: "boolean",
    ...normalizeParams(params)
  });
}
function _null2(Class, params) {
  return new Class({
    type: "null",
    ...normalizeParams(params)
  });
}
function _unknown(Class) {
  return new Class({
    type: "unknown"
  });
}
function _never(Class, params) {
  return new Class({
    type: "never",
    ...normalizeParams(params)
  });
}
function _lt(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _lte(value, params) {
  return new $ZodCheckLessThan({
    check: "less_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _gt(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: false
  });
}
function _gte(value, params) {
  return new $ZodCheckGreaterThan({
    check: "greater_than",
    ...normalizeParams(params),
    value,
    inclusive: true
  });
}
function _multipleOf(value, params) {
  return new $ZodCheckMultipleOf({
    check: "multiple_of",
    ...normalizeParams(params),
    value
  });
}
function _maxLength(maximum, params) {
  const ch = new $ZodCheckMaxLength({
    check: "max_length",
    ...normalizeParams(params),
    maximum
  });
  return ch;
}
function _minLength(minimum, params) {
  return new $ZodCheckMinLength({
    check: "min_length",
    ...normalizeParams(params),
    minimum
  });
}
function _length(length, params) {
  return new $ZodCheckLengthEquals({
    check: "length_equals",
    ...normalizeParams(params),
    length
  });
}
function _regex(pattern, params) {
  return new $ZodCheckRegex({
    check: "string_format",
    format: "regex",
    ...normalizeParams(params),
    pattern
  });
}
function _lowercase(params) {
  return new $ZodCheckLowerCase({
    check: "string_format",
    format: "lowercase",
    ...normalizeParams(params)
  });
}
function _uppercase(params) {
  return new $ZodCheckUpperCase({
    check: "string_format",
    format: "uppercase",
    ...normalizeParams(params)
  });
}
function _includes(includes, params) {
  return new $ZodCheckIncludes({
    check: "string_format",
    format: "includes",
    ...normalizeParams(params),
    includes
  });
}
function _startsWith(prefix, params) {
  return new $ZodCheckStartsWith({
    check: "string_format",
    format: "starts_with",
    ...normalizeParams(params),
    prefix
  });
}
function _endsWith(suffix, params) {
  return new $ZodCheckEndsWith({
    check: "string_format",
    format: "ends_with",
    ...normalizeParams(params),
    suffix
  });
}
function _overwrite(tx) {
  return new $ZodCheckOverwrite({
    check: "overwrite",
    tx
  });
}
function _normalize(form) {
  return _overwrite((input) => input.normalize(form));
}
function _trim() {
  return _overwrite((input) => input.trim());
}
function _toLowerCase() {
  return _overwrite((input) => input.toLowerCase());
}
function _toUpperCase() {
  return _overwrite((input) => input.toUpperCase());
}
function _slugify() {
  return _overwrite((input) => slugify(input));
}
function _array(Class, element, params) {
  return new Class({
    type: "array",
    element,
    ...normalizeParams(params)
  });
}
function _refine(Class, fn, _params) {
  const schema = new Class({
    type: "custom",
    check: "custom",
    fn,
    ...normalizeParams(_params)
  });
  return schema;
}
function _superRefine(fn, params) {
  const ch = _check((payload) => {
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, ch._zod.def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = ch);
        _issue.continue ?? (_issue.continue = !ch._zod.def.abort);
        payload.issues.push(issue(_issue));
      }
    };
    return fn(payload.value, payload);
  }, params);
  return ch;
}
function _check(fn, params) {
  const ch = new $ZodCheck({
    check: "custom",
    ...normalizeParams(params)
  });
  ch._zod.check = fn;
  return ch;
}
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/to-json-schema.js
function assignProps(target, ...sources) {
  for (const source of sources) {
    for (const key of Reflect.ownKeys(source)) {
      if (Object.prototype.propertyIsEnumerable.call(source, key)) {
        assignProp(target, key, source[key]);
      }
    }
  }
  return target;
}
function initializeContext(params) {
  let target = params?.target ?? "draft-2020-12";
  if (target === "draft-4")
    target = "draft-04";
  if (target === "draft-7")
    target = "draft-07";
  return {
    processors: params.processors ?? {},
    metadataRegistry: params?.metadata ?? globalRegistry,
    target,
    unrepresentable: params?.unrepresentable ?? "throw",
    override: params?.override ?? (() => {}),
    io: params?.io ?? "output",
    counter: 0,
    seen: new Map,
    sharedDefsExtractedFor: undefined,
    sharedEmitDoneFor: undefined,
    cycles: params?.cycles ?? "ref",
    reused: params?.reused ?? "inline",
    intersections: [],
    deferred: [],
    external: params?.external ?? undefined
  };
}
function handleUnrepresentable(schema, ctx, json, params, message) {
  const result = typeof ctx.unrepresentable === "function" ? ctx.unrepresentable({ zodSchema: schema, path: params.path, message }) : ctx.unrepresentable;
  if (result === "any")
    return false;
  if (result === undefined || result === "throw")
    throw new Error(message);
  Object.assign(json, result);
  return true;
}
function processSchema(schema, ctx, _params = { path: [], schemaPath: [] }) {
  var _a;
  const def = schema._zod.def;
  const seen = ctx.seen.get(schema);
  if (seen) {
    seen.count++;
    const isCycle = _params.schemaPath.includes(schema);
    if (isCycle) {
      seen.cycle = _params.path;
    }
    return seen.schema;
  }
  const result = { schema: {}, count: 1, cycle: undefined, path: _params.path };
  ctx.seen.set(schema, result);
  ctx.sharedDefsExtractedFor = undefined;
  ctx.sharedEmitDoneFor = undefined;
  const overrideSchema = schema._zod.toJSONSchema?.();
  if (overrideSchema) {
    result.schema = overrideSchema;
  } else {
    const params = {
      ..._params,
      schemaPath: [..._params.schemaPath, schema],
      path: _params.path
    };
    if (schema._zod.processJSONSchema) {
      schema._zod.processJSONSchema(ctx, result.schema, params);
    } else {
      const _json = result.schema;
      const processor = ctx.processors[def.type];
      if (!processor) {
        throw new Error(`[toJSONSchema]: Non-representable type encountered: ${def.type}`);
      }
      processor(schema, ctx, _json, params);
    }
    const parent = schema._zod.parent;
    if (parent) {
      if (!result.ref)
        result.ref = parent;
      processSchema(parent, ctx, params);
      ctx.seen.get(parent).isParent = true;
    }
  }
  const meta = ctx.metadataRegistry.get(schema);
  if (meta)
    assignProps(result.schema, meta);
  if (ctx.io === "input" && isTransforming(schema)) {
    delete result.schema.examples;
    delete result.schema.default;
  }
  if (ctx.io === "input" && "_prefault" in result.schema)
    (_a = result.schema).default ?? (_a.default = result.schema._prefault);
  delete result.schema._prefault;
  const _result = ctx.seen.get(schema);
  return _result.schema;
}
function encodeJSONPointerSegment(segment) {
  return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}
function extractDefs(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  if (ctx.external && ctx.sharedDefsExtractedFor === ctx.external)
    return;
  const idToSchema = new Map;
  for (const entry of ctx.seen.entries()) {
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      const existing = idToSchema.get(id);
      if (existing && existing !== entry[0]) {
        throw new Error(`Duplicate schema id "${id}" detected during JSON Schema conversion. Two different schemas cannot share the same id when converted together.`);
      }
      idToSchema.set(id, entry[0]);
    }
  }
  const makeURI = (entry) => {
    const defsSegment = ctx.target === "draft-2020-12" ? "$defs" : "definitions";
    if (ctx.external) {
      const externalId = ctx.external.registry.get(entry[0])?.id;
      const uriGenerator = ctx.external.uri ?? ((id) => id);
      if (externalId) {
        return { ref: uriGenerator(externalId) };
      }
      const id = entry[1].defId ?? entry[1].schema.id ?? `schema${ctx.counter++}`;
      entry[1].defId = id;
      return { defId: id, ref: `${uriGenerator("__shared")}#/${defsSegment}/${encodeJSONPointerSegment(id)}` };
    }
    const uriPrefix = `#`;
    const defUriPrefix = `${uriPrefix}/${defsSegment}/`;
    if (entry[1] === root && !entry[1].schema.id) {
      return { ref: uriPrefix };
    }
    const defId = entry[1].schema.id ?? `__schema${ctx.counter++}`;
    return { defId, ref: defUriPrefix + encodeJSONPointerSegment(defId) };
  };
  const extractToDef = (entry) => {
    if (entry[1].schema.$ref) {
      return;
    }
    const seen = entry[1];
    const { ref, defId } = makeURI(entry);
    seen.def = { ...seen.schema };
    if (defId)
      seen.defId = defId;
    const schema = seen.schema;
    for (const key in schema) {
      delete schema[key];
    }
    schema.$ref = ref;
  };
  if (ctx.cycles === "throw") {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.cycle) {
        throw new Error("Cycle detected: " + `#/${seen.cycle?.join("/")}/<root>` + '\n\nSet the `cycles` parameter to `"ref"` to resolve cyclical schemas with defs.');
      }
    }
  }
  for (const entry of ctx.seen.entries()) {
    const seen = entry[1];
    if (schema === entry[0]) {
      extractToDef(entry);
      continue;
    }
    if (ctx.external) {
      const ext = ctx.external.registry.get(entry[0])?.id;
      if (schema !== entry[0] && ext) {
        extractToDef(entry);
        continue;
      }
    }
    const id = ctx.metadataRegistry.get(entry[0])?.id;
    if (id) {
      extractToDef(entry);
      continue;
    }
    if (seen.cycle) {
      extractToDef(entry);
      continue;
    }
    if (seen.count > 1) {
      if (ctx.reused === "ref") {
        extractToDef(entry);
      }
    }
  }
  if (ctx.external)
    ctx.sharedDefsExtractedFor = ctx.external;
}
function compactTypeUnion(schema) {
  const options = schema.anyOf;
  if (!Array.isArray(options) || options.length === 0 || schema.type !== undefined)
    return;
  const types = [];
  for (const option of options) {
    if (!option || typeof option !== "object")
      return;
    compactTypeUnion(option);
    const keys = Object.keys(option);
    if (keys.length !== 1 || keys[0] !== "type")
      return;
    const type = option.type;
    for (const member of Array.isArray(type) ? type : [type]) {
      if (typeof member !== "string")
        return;
      if (!types.includes(member))
        types.push(member);
    }
  }
  delete schema.anyOf;
  schema.type = types.length === 1 ? types[0] : types;
}
var FOLDABLE_KEYS = new Set(["type", "properties", "required", "additionalProperties"]);
var UNION_KEYS = ["oneOf", "anyOf"];
function undeclaredConstraint(member) {
  const extra = member.additionalProperties;
  if (extra === undefined || extra === false || typeof extra !== "object" || extra === null)
    return null;
  return Object.keys(extra).length ? extra : null;
}
function foldObjects(members) {
  const objects = [];
  for (const member of members) {
    if (typeof member !== "object" || member.type !== "object")
      return null;
    for (const key in member) {
      if (!FOLDABLE_KEYS.has(key))
        return null;
    }
    objects.push(member);
  }
  const properties = {};
  const required = new Set;
  for (const object of objects) {
    for (const key in object.properties) {
      if (Object.prototype.hasOwnProperty.call(properties, key))
        continue;
      const parts = [];
      for (const other of objects) {
        const part = other.properties?.[key] ?? undeclaredConstraint(other);
        if (part === null || part === undefined)
          continue;
        if (!parts.some((seen) => JSON.stringify(seen) === JSON.stringify(part)))
          parts.push(part);
      }
      const merged = parts.length === 1 ? parts[0] : foldObjects(parts) ?? { allOf: parts };
      assignProp(properties, key, merged);
    }
    for (const key of object.required ?? [])
      required.add(key);
  }
  const folded = { type: "object", properties };
  if (required.size)
    folded.required = [...required];
  if (objects.every((object) => object.additionalProperties === false)) {
    folded.additionalProperties = false;
  } else {
    const constraints = [];
    for (const object of objects) {
      const constraint = undeclaredConstraint(object);
      if (constraint && !constraints.some((seen) => JSON.stringify(seen) === JSON.stringify(constraint)))
        constraints.push(constraint);
    }
    if (constraints.length === 1)
      folded.additionalProperties = constraints[0];
    else if (constraints.length > 1)
      folded.additionalProperties = { allOf: constraints };
  }
  return folded;
}
function foldIntersection(json) {
  const allOf = json.allOf;
  if (!Array.isArray(allOf) || allOf.length < 2)
    return;
  for (const key of FOLDABLE_KEYS)
    if (key in json)
      return;
  const unions = allOf.filter((m) => UNION_KEYS.some((k) => Array.isArray(m[k])));
  let folded = null;
  if (!unions.length) {
    folded = foldObjects(allOf);
  } else {
    const union = unions[0];
    const keyword = UNION_KEYS.find((k) => Array.isArray(union[k]));
    if (Object.keys(union).length !== 1)
      return;
    const rest = allOf.filter((m) => m !== union);
    const branches = union[keyword].map((branch) => foldObjects([...rest, branch]));
    if (branches.some((b) => !b))
      return;
    folded = { [keyword]: branches };
  }
  if (!folded)
    return;
  delete json.allOf;
  assignProps(json, folded);
}
function finalize(ctx, schema) {
  const root = ctx.seen.get(schema);
  if (!root)
    throw new Error("Unprocessed schema. This is a bug in Zod.");
  const flattenRef = (zodSchema) => {
    const seen = ctx.seen.get(zodSchema);
    if (seen.ref === null)
      return;
    const schema = seen.def ?? seen.schema;
    const _cached = { ...schema };
    const ref = seen.ref;
    seen.ref = null;
    if (ref) {
      flattenRef(ref);
      const refSeen = ctx.seen.get(ref);
      const refSchema = refSeen.schema;
      if (refSchema.$ref && (ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0")) {
        schema.allOf = schema.allOf ?? [];
        schema.allOf.push(refSchema);
      } else {
        assignProps(schema, refSchema);
      }
      assignProps(schema, _cached);
      const isParentRef = zodSchema._zod.parent === ref;
      if (isParentRef) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (!(key in _cached)) {
            delete schema[key];
          }
        }
      }
      if (refSchema.$ref && refSeen.def) {
        for (const key in schema) {
          if (key === "$ref" || key === "allOf")
            continue;
          if (key in refSeen.def && JSON.stringify(schema[key]) === JSON.stringify(refSeen.def[key])) {
            delete schema[key];
          }
        }
      }
    }
    const parent = zodSchema._zod.parent;
    if (parent && parent !== ref) {
      flattenRef(parent);
      const parentSeen = ctx.seen.get(parent);
      if (parentSeen?.schema.$ref) {
        schema.$ref = parentSeen.schema.$ref;
        if (parentSeen.def) {
          for (const key in schema) {
            if (key === "$ref" || key === "allOf")
              continue;
            if (key in parentSeen.def && JSON.stringify(schema[key]) === JSON.stringify(parentSeen.def[key])) {
              delete schema[key];
            }
          }
        }
      }
    }
    ctx.override({
      zodSchema,
      jsonSchema: schema,
      path: seen.path ?? []
    });
  };
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of [...ctx.seen.entries()].reverse()) {
      flattenRef(entry[0]);
    }
    if (ctx.target !== "openapi-3.0") {
      for (const entry of ctx.seen.entries()) {
        compactTypeUnion(entry[1].def ?? entry[1].schema);
      }
    }
    for (const rewrite of ctx.deferred)
      rewrite();
    if (ctx.intersections.length) {
      const carriers = new Map;
      for (const seen of ctx.seen.values()) {
        for (const json of [seen.schema, seen.def]) {
          const allOf = json?.allOf;
          if (!Array.isArray(allOf))
            continue;
          const existing = carriers.get(allOf);
          if (existing)
            existing.push(json);
          else
            carriers.set(allOf, [json]);
        }
      }
      for (const allOf of ctx.intersections) {
        for (const json of carriers.get(allOf) ?? [])
          foldIntersection(json);
      }
    }
  }
  const result = {};
  if (ctx.target === "draft-2020-12") {
    result.$schema = "https://json-schema.org/draft/2020-12/schema";
  } else if (ctx.target === "draft-07") {
    result.$schema = "http://json-schema.org/draft-07/schema#";
  } else if (ctx.target === "draft-04") {
    result.$schema = "http://json-schema.org/draft-04/schema#";
  } else if (ctx.target === "openapi-3.0") {}
  if (ctx.external?.uri) {
    const id = ctx.external.registry.get(schema)?.id;
    if (!id)
      throw new Error("Schema is missing an `id` property");
    result.$id = ctx.external.uri(id);
  }
  assignProps(result, root.defId ? root.schema : root.def ?? root.schema);
  const rootMetaId = ctx.metadataRegistry.get(schema)?.id;
  if (rootMetaId !== undefined && result.id === rootMetaId)
    delete result.id;
  const defs = ctx.external?.defs ?? {};
  if (!ctx.external || ctx.sharedEmitDoneFor !== ctx.external) {
    for (const entry of ctx.seen.entries()) {
      const seen = entry[1];
      if (seen.def && seen.defId) {
        if (seen.def.id === seen.defId)
          delete seen.def.id;
        assignProp(defs, seen.defId, seen.def);
      }
    }
  }
  if (ctx.external)
    ctx.sharedEmitDoneFor = ctx.external;
  if (ctx.external) {} else {
    if (Object.keys(defs).length > 0) {
      if (ctx.target === "draft-2020-12") {
        result.$defs = defs;
      } else {
        result.definitions = defs;
      }
    }
  }
  try {
    const finalized = JSON.parse(JSON.stringify(result));
    Object.defineProperty(finalized, "~standard", {
      value: {
        ...schema["~standard"],
        jsonSchema: {
          input: createStandardJSONSchemaMethod(schema, "input", ctx.processors),
          output: createStandardJSONSchemaMethod(schema, "output", ctx.processors)
        }
      },
      enumerable: false,
      writable: false
    });
    return finalized;
  } catch (_err) {
    throw new Error("Error converting schema to JSON.");
  }
}
function isTransforming(_schema, _ctx) {
  const ctx = _ctx ?? { seen: new Set };
  if (ctx.seen.has(_schema))
    return false;
  ctx.seen.add(_schema);
  const def = _schema._zod.def;
  if (def.type === "transform")
    return true;
  if (def.type === "array")
    return isTransforming(def.element, ctx);
  if (def.type === "set")
    return isTransforming(def.valueType, ctx);
  if (def.type === "lazy")
    return isTransforming(def.getter(), ctx);
  if (def.type === "promise" || def.type === "optional" || def.type === "nonoptional" || def.type === "nullable" || def.type === "readonly" || def.type === "default" || def.type === "prefault" || def.type === "catch") {
    return isTransforming(def.innerType, ctx);
  }
  if (def.type === "intersection") {
    return isTransforming(def.left, ctx) || isTransforming(def.right, ctx);
  }
  if (def.type === "record" || def.type === "map") {
    return isTransforming(def.keyType, ctx) || isTransforming(def.valueType, ctx);
  }
  if (def.type === "pipe") {
    if (_schema._zod.traits.has("$ZodCodec"))
      return true;
    return isTransforming(def.in, ctx) || isTransforming(def.out, ctx);
  }
  if (def.type === "object") {
    for (const key in def.shape) {
      if (isTransforming(def.shape[key], ctx))
        return true;
    }
    return false;
  }
  if (def.type === "union") {
    for (const option of def.options) {
      if (isTransforming(option, ctx))
        return true;
    }
    return false;
  }
  if (def.type === "tuple") {
    for (const item of def.items) {
      if (isTransforming(item, ctx))
        return true;
    }
    if (def.rest && isTransforming(def.rest, ctx))
      return true;
    return false;
  }
  return false;
}
var createToJSONSchemaMethod = (schema, processors = {}) => (params) => {
  const ctx = initializeContext({ ...params, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
var createStandardJSONSchemaMethod = (schema, io, processors = {}) => (params) => {
  const { libraryOptions, target } = params ?? {};
  const ctx = initializeContext({ ...libraryOptions ?? {}, target, io, processors });
  processSchema(schema, ctx);
  extractDefs(ctx, schema);
  return finalize(ctx, schema);
};
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/core/json-schema-processors.js
var narrowMin = (agg, key, value) => {
  if (agg[key] === undefined || value > agg[key])
    agg[key] = value;
};
var narrowMax = (agg, key, value) => {
  if (agg[key] === undefined || value < agg[key])
    agg[key] = value;
};
var narrowBoth = (agg, value) => {
  narrowMin(agg, "minimum", value);
  narrowMax(agg, "maximum", value);
};
var addDivisor = (agg, value) => {
  agg.multipleOf ?? (agg.multipleOf = []);
  if (!agg.multipleOf.includes(value))
    agg.multipleOf.push(value);
};
var addPattern = (agg, pattern) => {
  agg.patterns ?? (agg.patterns = new Set);
  agg.patterns.add(pattern);
};
var intersectMime = (agg, mime) => {
  agg.mime = agg.mime ? agg.mime.filter((m) => mime.includes(m)) : [...mime];
};
var setFormat = (agg, format) => {
  agg.format = format;
  if (format.includes("int"))
    agg.isInt = true;
};
var minContributor = (agg, def) => narrowMin(agg, "minimum", def.minimum);
var maxContributor = (agg, def) => narrowMax(agg, "maximum", def.maximum);
var formatContributor = (ranges) => (agg, def) => {
  setFormat(agg, def.format);
  const [minimum, maximum] = ranges[def.format];
  narrowMin(agg, "minimum", minimum);
  narrowMax(agg, "maximum", maximum);
};
var contributors = {
  greater_than: (agg, def) => narrowMin(agg, def.inclusive ? "minimum" : "exclusiveMinimum", def.value),
  less_than: (agg, def) => narrowMax(agg, def.inclusive ? "maximum" : "exclusiveMaximum", def.value),
  multiple_of: (agg, def) => addDivisor(agg, def.value),
  number_format: formatContributor(NUMBER_FORMAT_RANGES),
  bigint_format: formatContributor(BIGINT_FORMAT_RANGES),
  min_length: minContributor,
  max_length: maxContributor,
  length_equals: (agg, def) => narrowBoth(agg, def.length),
  min_size: minContributor,
  max_size: maxContributor,
  size_equals: (agg, def) => narrowBoth(agg, def.size),
  string_format: (agg, def) => {
    setFormat(agg, def.format);
    if (def.pattern)
      addPattern(agg, def.pattern);
    if (def.format === "base64" || def.format === "base64url")
      agg.contentEncoding = def.format;
    if (def.local || def.precision === -1)
      agg.laxFormat = true;
  },
  mime_type: (agg, def) => intersectMime(agg, def.mime)
};
function aggregateChecks(schema) {
  const agg = {};
  const def = schema._zod.def;
  const list = schema._zod.traits.has("$ZodCheck") ? [schema, ...def.checks ?? []] : def.checks ?? [];
  for (const ch of list)
    contributors[ch._zod.def.check]?.(agg, ch._zod.def);
  const bag = schema._zod.bag;
  if (bag.minimum !== undefined)
    narrowMin(agg, "minimum", bag.minimum);
  if (bag.exclusiveMinimum !== undefined)
    narrowMin(agg, "exclusiveMinimum", bag.exclusiveMinimum);
  if (bag.maximum !== undefined)
    narrowMax(agg, "maximum", bag.maximum);
  if (bag.exclusiveMaximum !== undefined)
    narrowMax(agg, "exclusiveMaximum", bag.exclusiveMaximum);
  if (bag.multipleOf !== undefined)
    addDivisor(agg, bag.multipleOf);
  if (bag.format !== undefined) {
    agg.format ?? (agg.format = bag.format);
    if (bag.format.includes("int"))
      agg.isInt = true;
  }
  if (bag.mime)
    intersectMime(agg, bag.mime);
  for (const pattern of bag.patterns ?? [])
    addPattern(agg, pattern);
  return agg;
}
var formatMap = {
  guid: "uuid",
  url: "uri",
  datetime: "date-time",
  json_string: "json-string",
  regex: ""
};
var exactPatterns = new Map([
  [base64Charset, base64],
  [base64urlCharset, base64url]
]);
var exactPattern = (p) => exactPatterns.get(p) ?? p;
var stringProcessor = (schema, ctx, _json, _params) => {
  const json = _json;
  json.type = "string";
  const { minimum, maximum, format, patterns, contentEncoding, laxFormat } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minLength = minimum;
  if (typeof maximum === "number")
    json.maxLength = maximum;
  if (format) {
    json.format = formatMap[format] ?? format;
    if (json.format === "")
      delete json.format;
    if (format === "time" || laxFormat) {
      delete json.format;
    }
  }
  if (contentEncoding)
    json.contentEncoding = contentEncoding;
  if (patterns && patterns.size > 0) {
    const patternList = [...patterns].map(exactPattern);
    if (patternList.length === 1)
      json.pattern = patternList[0].source;
    else if (patternList.length > 1) {
      json.allOf = [
        ...patternList.map((regex) => ({
          ...ctx.target === "draft-07" || ctx.target === "draft-04" || ctx.target === "openapi-3.0" ? { type: "string" } : {},
          pattern: regex.source
        }))
      ];
    }
  }
};
var numberProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const { minimum, maximum, multipleOf, exclusiveMaximum, exclusiveMinimum, isInt } = aggregateChecks(schema);
  json.type = isInt ? "integer" : "number";
  const exMin = typeof exclusiveMinimum === "number" && exclusiveMinimum >= (minimum ?? Number.NEGATIVE_INFINITY);
  const exMax = typeof exclusiveMaximum === "number" && exclusiveMaximum <= (maximum ?? Number.POSITIVE_INFINITY);
  const legacy = ctx.target === "draft-04" || ctx.target === "openapi-3.0";
  if (exMin) {
    if (legacy) {
      json.minimum = exclusiveMinimum;
      json.exclusiveMinimum = true;
    } else {
      json.exclusiveMinimum = exclusiveMinimum;
    }
  } else if (typeof minimum === "number") {
    json.minimum = minimum;
  }
  if (exMax) {
    if (legacy) {
      json.maximum = exclusiveMaximum;
      json.exclusiveMaximum = true;
    } else {
      json.exclusiveMaximum = exclusiveMaximum;
    }
  } else if (typeof maximum === "number") {
    json.maximum = maximum;
  }
  if (multipleOf) {
    const divisors = new Set;
    for (const divisor of multipleOf) {
      if (Number.isFinite(divisor) && divisor !== 0)
        divisors.add(Math.abs(divisor));
      else
        handleUnrepresentable(schema, ctx, json, params, `A multipleOf divisor of ${divisor} cannot be represented in JSON Schema`);
    }
    const [first, ...rest] = divisors;
    if (first !== undefined)
      json.multipleOf = first;
    if (rest.length)
      json.allOf = [...json.allOf ?? [], ...rest.map((m) => ({ multipleOf: m }))];
  }
};
var booleanProcessor = (_schema, _ctx, json, _params) => {
  json.type = "boolean";
};
var nullProcessor = (_schema, ctx, json, _params) => {
  if (ctx.target === "openapi-3.0") {
    json.type = "string";
    json.nullable = true;
    json.enum = [null];
  } else {
    json.type = "null";
  }
};
var neverProcessor = (_schema, _ctx, json, _params) => {
  json.not = {};
};
var unknownProcessor = (_schema, _ctx, _json, _params) => {};
var enumProcessor = (schema, _ctx, json, _params) => {
  const def = schema._zod.def;
  const values = getEnumValues(def.entries);
  if (values.length === 0) {
    json.not = {};
    return;
  }
  if (values.every((v) => typeof v === "number"))
    json.type = "number";
  if (values.every((v) => typeof v === "string"))
    json.type = "string";
  json.enum = values;
};
var literalProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  if (def.values.length === 0) {
    json.not = {};
    return;
  }
  const vals = [];
  for (const val of def.values) {
    if (val === undefined) {
      if (handleUnrepresentable(schema, ctx, json, params, "Literal `undefined` cannot be represented in JSON Schema"))
        return;
    } else if (typeof val === "bigint") {
      if (handleUnrepresentable(schema, ctx, json, params, "BigInt literals cannot be represented in JSON Schema"))
        return;
      vals.push(Number(val));
    } else {
      vals.push(val);
    }
  }
  if (vals.length === 0) {} else if (vals.length === 1) {
    const val = vals[0];
    json.type = val === null ? "null" : typeof val;
    if (ctx.target === "draft-04" || ctx.target === "openapi-3.0") {
      json.enum = [val];
    } else {
      json.const = val;
    }
  } else {
    if (vals.every((v) => typeof v === "number"))
      json.type = "number";
    if (vals.every((v) => typeof v === "string"))
      json.type = "string";
    if (vals.every((v) => typeof v === "boolean"))
      json.type = "boolean";
    if (vals.every((v) => v === null))
      json.type = "null";
    json.enum = vals;
  }
};
var customProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Custom types cannot be represented in JSON Schema");
};
var transformProcessor = (schema, ctx, json, params) => {
  handleUnrepresentable(schema, ctx, json, params, "Transforms cannot be represented in JSON Schema");
};
var arrayProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const { minimum, maximum } = aggregateChecks(schema);
  if (typeof minimum === "number")
    json.minItems = minimum;
  if (typeof maximum === "number")
    json.maxItems = maximum;
  json.type = "array";
  json.items = processSchema(def.element, ctx, {
    ...params,
    path: [...params.path, "items"]
  });
};
function inputOptin(schema) {
  const def = schema._zod.def;
  if (def.type === "pipe" && def.in._zod.traits.has("$ZodTransform")) {
    return inputOptin(def.out);
  }
  if (def.type === "catch") {
    return inputOptin(def.innerType);
  }
  return schema._zod.optin;
}
var objectProcessor = (schema, ctx, _json, params) => {
  const json = _json;
  const def = schema._zod.def;
  const shape = def.shape;
  const symbolKeys = Object.getOwnPropertySymbols(shape);
  if (symbolKeys.length && handleUnrepresentable(schema, ctx, json, params, "Symbol keys cannot be represented in JSON Schema")) {
    return;
  }
  json.type = "object";
  json.properties = {};
  for (const key in shape) {
    assignProp(json.properties, key, processSchema(shape[key], ctx, {
      ...params,
      path: [...params.path, "properties", key]
    }));
  }
  const requiredKeys = [];
  for (const key of Object.keys(shape)) {
    const field = def.shape[key];
    if (ctx.io === "input" ? inputOptin(field) === undefined : field._zod.optout === undefined) {
      requiredKeys.push(key);
    }
  }
  if (requiredKeys.length > 0) {
    json.required = requiredKeys;
  }
  if (def.catchall?._zod.def.type === "never") {
    json.additionalProperties = false;
  } else if (!def.catchall) {
    if (ctx.io === "output")
      json.additionalProperties = false;
  } else if (def.catchall) {
    json.additionalProperties = processSchema(def.catchall, ctx, {
      ...params,
      path: [...params.path, "additionalProperties"]
    });
  }
};
var unionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const isExclusive = def.inclusive === false;
  const options = def.options.map((x, i) => processSchema(x, ctx, {
    ...params,
    path: [...params.path, isExclusive ? "oneOf" : "anyOf", i]
  }));
  if (isExclusive) {
    json.oneOf = options;
  } else {
    json.anyOf = options;
  }
};
var intersectionProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const a = processSchema(def.left, ctx, {
    ...params,
    path: [...params.path, "allOf", 0]
  });
  const b = processSchema(def.right, ctx, {
    ...params,
    path: [...params.path, "allOf", 1]
  });
  const isSimpleIntersection = (val) => ("allOf" in val) && Object.keys(val).length === 1;
  const allOf = [
    ...isSimpleIntersection(a) ? a.allOf : [a],
    ...isSimpleIntersection(b) ? b.allOf : [b]
  ];
  json.allOf = allOf;
  ctx.intersections.push(allOf);
};
var pendingRecords = new WeakMap;
var nullableProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  const inner = processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  if (ctx.target === "openapi-3.0") {
    seen.ref = def.innerType;
    json.nullable = true;
  } else {
    json.anyOf = [inner, { type: "null" }];
  }
};
var nonoptionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
var UNREPRESENTABLE_DEFAULT = Symbol();
function serializeDefaultValue(value, schema, ctx, json, params) {
  let unrepresentable = false;
  const serialized = JSON.stringify(value, (_, val) => {
    if (typeof val !== "bigint")
      return val;
    unrepresentable = true;
    return null;
  });
  if (!unrepresentable)
    return JSON.parse(serialized);
  handleUnrepresentable(schema, ctx, json, params, "BigInt defaults cannot be represented in JSON Schema");
  return UNREPRESENTABLE_DEFAULT;
}
var defaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json.default = value;
};
var prefaultProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  if (ctx.io !== "input")
    return;
  const value = serializeDefaultValue(def.defaultValue, schema, ctx, json, params);
  if (value !== UNREPRESENTABLE_DEFAULT)
    json._prefault = value;
};
var catchProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  let catchValue;
  try {
    catchValue = def.catchValue(undefined);
  } catch {
    handleUnrepresentable(schema, ctx, json, params, "Dynamic catch values are not supported in JSON Schema");
    return;
  }
  json.default = catchValue;
};
var pipeProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  const inIsTransform = def.in._zod.traits.has("$ZodTransform");
  const innerType = ctx.io === "input" ? inIsTransform ? def.out : def.in : def.out;
  processSchema(innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = innerType;
};
var readonlyProcessor = (schema, ctx, json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
  json.readOnly = true;
};
var optionalProcessor = (schema, ctx, _json, params) => {
  const def = schema._zod.def;
  processSchema(def.innerType, ctx, params);
  const seen = ctx.seen.get(schema);
  seen.ref = def.innerType;
};
// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/errors.js
var _installedErrorProtos = /* @__PURE__ */ new WeakSet([Object.prototype, Error.prototype]);
function _lazyMethod(proto, key, make) {
  Object.defineProperty(proto, key, {
    configurable: true,
    enumerable: false,
    get() {
      const value = make(this);
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
      return value;
    },
    set(value) {
      Object.defineProperty(this, key, { value, configurable: true, writable: true });
    }
  });
}
var initializer2 = (inst, issues) => {
  $ZodError.init(inst, issues);
  inst.name = "ZodError";
  const proto = Object.getPrototypeOf(inst);
  if (_installedErrorProtos.has(proto))
    return;
  _installedErrorProtos.add(proto);
  _lazyMethod(proto, "format", (self) => (mapper) => formatError(self, mapper));
  _lazyMethod(proto, "flatten", (self) => (mapper) => flattenError(self, mapper));
  _lazyMethod(proto, "addIssue", (self) => (issue) => {
    self.issues.push(issue);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  _lazyMethod(proto, "addIssues", (self) => (issues) => {
    self.issues.push(...issues);
    self.message = JSON.stringify(self.issues, jsonStringifyReplacer, 2);
  });
  Object.defineProperty(proto, "isEmpty", {
    configurable: true,
    enumerable: false,
    get() {
      return this.issues.length === 0;
    }
  });
};
var ZodRealError = /* @__PURE__ */ $constructor("ZodError", initializer2, undefined, {
  Parent: Error
});

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/parse.js
var parse2 = /* @__PURE__ */ _parse(ZodRealError);
var parseAsync = /* @__PURE__ */ _parseAsync(ZodRealError);
var safeParse = /* @__PURE__ */ _safeParse(ZodRealError);
var safeParseAsync = /* @__PURE__ */ _safeParseAsync(ZodRealError);
var encode = /* @__PURE__ */ _encode(ZodRealError);
var decode = /* @__PURE__ */ _decode(ZodRealError);
var encodeAsync = /* @__PURE__ */ _encodeAsync(ZodRealError);
var decodeAsync = /* @__PURE__ */ _decodeAsync(ZodRealError);
var safeEncode = /* @__PURE__ */ _safeEncode(ZodRealError);
var safeDecode = /* @__PURE__ */ _safeDecode(ZodRealError);
var safeEncodeAsync = /* @__PURE__ */ _safeEncodeAsync(ZodRealError);
var safeDecodeAsync = /* @__PURE__ */ _safeDecodeAsync(ZodRealError);

// ../../../../.local/share/pnpm/store/v11/links/@/zod/4.6.7/4c9f15c99caaca8b83ba8ab68f247a75121c86fb7e498876ed36daccd0f3d3ce/node_modules/zod/v4/classic/schemas.js
function _ensureDefaultLocale() {
  if (!globalConfig.localeError)
    config(en_default());
}
function _ensureDefaultMemoizer() {
  if (!globalConfig.memoizer)
    config({ memoizer: memoizer() });
}
var ZodType = /* @__PURE__ */ $constructor("ZodType", (inst, def) => {
  _ensureDefaultLocale();
  $ZodType.init(inst, def);
  inst.def = def;
  inst.type = def.type;
  return inst;
}, {
  check(...chks) {
    const def = this.def;
    return this.clone(mergeDefs(def, {
      checks: [
        ...def.checks ?? [],
        ...chks.map((ch) => typeof ch === "function" ? { _zod: { check: ch, def: { check: "custom" }, onattach: [] } } : ch)
      ]
    }), { parent: true });
  },
  with(...chks) {
    return this.check(...chks);
  },
  clone(def, params) {
    return clone(this, def, params);
  },
  brand() {
    return this;
  },
  register(reg, meta) {
    reg.add(this, meta);
    return this;
  },
  refine(check, params) {
    return this.check(refine(check, params));
  },
  superRefine(refinement, params) {
    return this.check(superRefine(refinement, params));
  },
  overwrite(fn) {
    return this.check(_overwrite(fn));
  },
  optional() {
    return optional(this);
  },
  exactOptional() {
    return exactOptional(this);
  },
  nullable() {
    return nullable(this);
  },
  nullish() {
    return optional(nullable(this));
  },
  nonoptional(params) {
    return nonoptional(this, params);
  },
  array() {
    return array(this);
  },
  or(arg) {
    return union([this, arg]);
  },
  and(arg) {
    return intersection(this, arg);
  },
  transform(tx) {
    return pipe(this, transform(tx));
  },
  default(d) {
    return _default(this, d);
  },
  prefault(d) {
    return prefault(this, d);
  },
  catch(params) {
    return _catch(this, params);
  },
  pipe(target) {
    return pipe(this, target);
  },
  readonly() {
    return readonly(this);
  },
  describe(description) {
    const cl = this.clone();
    globalRegistry.add(cl, { description });
    return cl;
  },
  meta(...args) {
    if (args.length === 0)
      return globalRegistry.get(this);
    const cl = this.clone();
    globalRegistry.add(cl, args[0]);
    return cl;
  },
  isOptional() {
    return this.safeParse(undefined).success;
  },
  isNullable() {
    return this.safeParse(null).success;
  },
  apply(fn, ...args) {
    return args.length === 0 ? fn(this) : fn(this, ...args);
  },
  get "~standard"() {
    return hide(this, "~standard", {
      ...standardProps(this),
      jsonSchema: {
        input: createStandardJSONSchemaMethod(this, "input"),
        output: createStandardJSONSchemaMethod(this, "output")
      }
    });
  },
  set "~standard"(value) {
    own(this, "~standard", value);
  },
  parse: function _parse(data, params) {
    return parse2(this, data, params, { callee: _parse });
  },
  parseAsync: async function _parseAsync(data, params) {
    return await parseAsync(this, data, params, { callee: _parseAsync });
  },
  safeParse(data, params) {
    return safeParse(this, data, params);
  },
  async safeParseAsync(data, params) {
    return safeParseAsync(this, data, params);
  },
  get spa() {
    return this?.safeParseAsync;
  },
  set spa(value) {
    own(this, "spa", value);
  },
  validate(data, params) {
    return validate(this, data, params);
  },
  validateAsync(data, params) {
    return validateAsync(this, data, params);
  },
  encode: function _encode(data, params) {
    return encode(this, data, params, { callee: _encode });
  },
  decode: function _decode(data, params) {
    return decode(this, data, params, { callee: _decode });
  },
  encodeAsync: async function _encodeAsync(data, params) {
    return await encodeAsync(this, data, params, { callee: _encodeAsync });
  },
  decodeAsync: async function _decodeAsync(data, params) {
    return await decodeAsync(this, data, params, { callee: _decodeAsync });
  },
  safeEncode(data, params) {
    return safeEncode(this, data, params);
  },
  safeDecode(data, params) {
    return safeDecode(this, data, params);
  },
  async safeEncodeAsync(data, params) {
    return safeEncodeAsync(this, data, params);
  },
  async safeDecodeAsync(data, params) {
    return safeDecodeAsync(this, data, params);
  },
  toJSONSchema(params) {
    return createToJSONSchemaMethod(this, {})(params);
  },
  get description() {
    return globalRegistry.get(this)?.description;
  },
  get _def() {
    return this._zod.def;
  }
});
var _ZodString = /* @__PURE__ */ $constructor("_ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => stringProcessor(inst, ctx, json, params);
}, /* @__PURE__ */ derived({
  format: (inst) => aggregateChecks(inst).format ?? null,
  minLength: (inst) => aggregateChecks(inst).minimum ?? null,
  maxLength: (inst) => aggregateChecks(inst).maximum ?? null
}, {
  regex(...args) {
    return this.check(_regex(...args));
  },
  includes(...args) {
    return this.check(_includes(...args));
  },
  startsWith(...args) {
    return this.check(_startsWith(...args));
  },
  endsWith(...args) {
    return this.check(_endsWith(...args));
  },
  min(...args) {
    return this.check(_minLength(...args));
  },
  max(...args) {
    return this.check(_maxLength(...args));
  },
  length(...args) {
    return this.check(_length(...args));
  },
  nonempty(...args) {
    return this.check(_minLength(1, ...args));
  },
  lowercase(params) {
    return this.check(_lowercase(params));
  },
  uppercase(params) {
    return this.check(_uppercase(params));
  },
  trim() {
    return this.check(_trim());
  },
  normalize(...args) {
    return this.check(_normalize(...args));
  },
  toLowerCase() {
    return this.check(_toLowerCase());
  },
  toUpperCase() {
    return this.check(_toUpperCase());
  },
  slugify() {
    return this.check(_slugify());
  }
}));
var ZodString = /* @__PURE__ */ $constructor("ZodString", (inst, def) => {
  $ZodString.init(inst, def);
  _ZodString.init(inst, def);
}, {
  email(params) {
    return this.check(_email(ZodEmail, params));
  },
  url(params) {
    return this.check(_url(ZodURL, params));
  },
  jwt(params) {
    return this.check(_jwt(ZodJWT, params));
  },
  emoji(params) {
    return this.check(_emoji2(ZodEmoji, params));
  },
  guid(params) {
    return this.check(_guid(ZodGUID, params));
  },
  uuid(params) {
    return this.check(_uuid(ZodUUID, params));
  },
  uuidv4(params) {
    return this.check(_uuidv4(ZodUUID, params));
  },
  uuidv6(params) {
    return this.check(_uuidv6(ZodUUID, params));
  },
  uuidv7(params) {
    return this.check(_uuidv7(ZodUUID, params));
  },
  nanoid(params) {
    return this.check(_nanoid(ZodNanoID, params));
  },
  cuid(params) {
    return this.check(_cuid(ZodCUID, params));
  },
  cuid2(params) {
    return this.check(_cuid2(ZodCUID2, params));
  },
  ulid(params) {
    return this.check(_ulid(ZodULID, params));
  },
  base64(params) {
    return this.check(_base64(ZodBase64, params));
  },
  base64url(params) {
    return this.check(_base64url(ZodBase64URL, params));
  },
  xid(params) {
    return this.check(_xid(ZodXID, params));
  },
  ksuid(params) {
    return this.check(_ksuid(ZodKSUID, params));
  },
  ipv4(params) {
    return this.check(_ipv4(ZodIPv4, params));
  },
  ipv6(params) {
    return this.check(_ipv6(ZodIPv6, params));
  },
  cidrv4(params) {
    return this.check(_cidrv4(ZodCIDRv4, params));
  },
  cidrv6(params) {
    return this.check(_cidrv6(ZodCIDRv6, params));
  },
  e164(params) {
    return this.check(_e164(ZodE164, params));
  },
  datetime(params) {
    return this.check(_isoDateTime(ZodISODateTime, params));
  },
  date(params) {
    return this.check(_isoDate(ZodISODate, params));
  },
  time(params) {
    return this.check(_isoTime(ZodISOTime, params));
  },
  duration(params) {
    return this.check(_isoDuration(ZodISODuration, params));
  }
});
function string2(params) {
  return _string(ZodString, params);
}
var ZodStringFormat = /* @__PURE__ */ $constructor("ZodStringFormat", (inst, def) => {
  $ZodStringFormat.init(inst, def);
  _ZodString.init(inst, def);
});
var ZodISODateTime = /* @__PURE__ */ $constructor("ZodISODateTime", (inst, def) => {
  $ZodISODateTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODate = /* @__PURE__ */ $constructor("ZodISODate", (inst, def) => {
  $ZodISODate.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISOTime = /* @__PURE__ */ $constructor("ZodISOTime", (inst, def) => {
  $ZodISOTime.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodISODuration = /* @__PURE__ */ $constructor("ZodISODuration", (inst, def) => {
  $ZodISODuration.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmail = /* @__PURE__ */ $constructor("ZodEmail", (inst, def) => {
  $ZodEmail.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodGUID = /* @__PURE__ */ $constructor("ZodGUID", (inst, def) => {
  $ZodGUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodUUID = /* @__PURE__ */ $constructor("ZodUUID", (inst, def) => {
  $ZodUUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodURL = /* @__PURE__ */ $constructor("ZodURL", (inst, def) => {
  $ZodURL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodEmoji = /* @__PURE__ */ $constructor("ZodEmoji", (inst, def) => {
  $ZodEmoji.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNanoID = /* @__PURE__ */ $constructor("ZodNanoID", (inst, def) => {
  $ZodNanoID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID = /* @__PURE__ */ $constructor("ZodCUID", (inst, def) => {
  $ZodCUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCUID2 = /* @__PURE__ */ $constructor("ZodCUID2", (inst, def) => {
  $ZodCUID2.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodULID = /* @__PURE__ */ $constructor("ZodULID", (inst, def) => {
  $ZodULID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodXID = /* @__PURE__ */ $constructor("ZodXID", (inst, def) => {
  $ZodXID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodKSUID = /* @__PURE__ */ $constructor("ZodKSUID", (inst, def) => {
  $ZodKSUID.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv4 = /* @__PURE__ */ $constructor("ZodIPv4", (inst, def) => {
  $ZodIPv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodIPv6 = /* @__PURE__ */ $constructor("ZodIPv6", (inst, def) => {
  $ZodIPv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv4 = /* @__PURE__ */ $constructor("ZodCIDRv4", (inst, def) => {
  $ZodCIDRv4.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodCIDRv6 = /* @__PURE__ */ $constructor("ZodCIDRv6", (inst, def) => {
  $ZodCIDRv6.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64 = /* @__PURE__ */ $constructor("ZodBase64", (inst, def) => {
  $ZodBase64.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodBase64URL = /* @__PURE__ */ $constructor("ZodBase64URL", (inst, def) => {
  $ZodBase64URL.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodE164 = /* @__PURE__ */ $constructor("ZodE164", (inst, def) => {
  $ZodE164.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodJWT = /* @__PURE__ */ $constructor("ZodJWT", (inst, def) => {
  $ZodJWT.init(inst, def);
  ZodStringFormat.init(inst, def);
});
var ZodNumber = /* @__PURE__ */ $constructor("ZodNumber", (inst, def) => {
  $ZodNumber.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => numberProcessor(inst, ctx, json, params);
  inst.isFinite = true;
}, /* @__PURE__ */ derived({
  minValue: (inst) => {
    const { minimum, exclusiveMinimum } = aggregateChecks(inst);
    return Math.max(minimum ?? Number.NEGATIVE_INFINITY, exclusiveMinimum ?? Number.NEGATIVE_INFINITY);
  },
  maxValue: (inst) => {
    const { maximum, exclusiveMaximum } = aggregateChecks(inst);
    return Math.min(maximum ?? Number.POSITIVE_INFINITY, exclusiveMaximum ?? Number.POSITIVE_INFINITY);
  },
  isInt: (inst) => {
    const { isInt, multipleOf } = aggregateChecks(inst);
    return !!isInt || !!multipleOf?.some(Number.isSafeInteger);
  },
  format: (inst) => aggregateChecks(inst).format ?? null
}, {
  gt(value, params) {
    return this.check(_gt(value, params));
  },
  gte(value, params) {
    return this.check(_gte(value, params));
  },
  min(value, params) {
    return this.check(_gte(value, params));
  },
  lt(value, params) {
    return this.check(_lt(value, params));
  },
  lte(value, params) {
    return this.check(_lte(value, params));
  },
  max(value, params) {
    return this.check(_lte(value, params));
  },
  int(params) {
    return this.check(int(params));
  },
  safe(params) {
    return this.check(int(params));
  },
  positive(params) {
    return this.check(_gt(0, params));
  },
  nonnegative(params) {
    return this.check(_gte(0, params));
  },
  negative(params) {
    return this.check(_lt(0, params));
  },
  nonpositive(params) {
    return this.check(_lte(0, params));
  },
  multipleOf(value, params) {
    return this.check(_multipleOf(value, params));
  },
  step(value, params) {
    return this.check(_multipleOf(value, params));
  },
  finite() {
    return this;
  }
}));
function number2(params) {
  return _number(ZodNumber, params);
}
var ZodNumberFormat = /* @__PURE__ */ $constructor("ZodNumberFormat", (inst, def) => {
  $ZodNumberFormat.init(inst, def);
  ZodNumber.init(inst, def);
});
function int(params) {
  return _int(ZodNumberFormat, params);
}
var ZodBoolean = /* @__PURE__ */ $constructor("ZodBoolean", (inst, def) => {
  $ZodBoolean.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => booleanProcessor(inst, ctx, json, params);
});
function boolean2(params) {
  return _boolean(ZodBoolean, params);
}
var ZodNull = /* @__PURE__ */ $constructor("ZodNull", (inst, def) => {
  $ZodNull.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullProcessor(inst, ctx, json, params);
});
function _null3(params) {
  return _null2(ZodNull, params);
}
var ZodUnknown = /* @__PURE__ */ $constructor("ZodUnknown", (inst, def) => {
  $ZodUnknown.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unknownProcessor(inst, ctx, json, params);
});
function unknown() {
  return _unknown(ZodUnknown);
}
var ZodNever = /* @__PURE__ */ $constructor("ZodNever", (inst, def) => {
  $ZodNever.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => neverProcessor(inst, ctx, json, params);
});
function never(params) {
  return _never(ZodNever, params);
}
var ZodArray = /* @__PURE__ */ $constructor("ZodArray", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodArray.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => arrayProcessor(inst, ctx, json, params);
  inst.element = def.element;
}, {
  min(n, params) {
    return this.check(_minLength(n, params));
  },
  nonempty(params) {
    return this.check(_minLength(1, params));
  },
  max(n, params) {
    return this.check(_maxLength(n, params));
  },
  length(n, params) {
    return this.check(_length(n, params));
  },
  unwrap() {
    return this.element;
  }
});
function array(element, params) {
  return _array(ZodArray, element, params);
}
var ZodObject = /* @__PURE__ */ $constructor("ZodObject", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodObjectJIT.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => objectProcessor(inst, ctx, json, params);
  installLazyProp(inst, "shape", (self) => self._zod.def.shape, false);
}, {
  keyof() {
    return _enum(Object.keys(this._zod.def.shape));
  },
  catchall(catchall) {
    return this.clone(mergeDefs(this._zod.def, { catchall }));
  },
  passthrough() {
    return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  loose() {
    return this.clone(mergeDefs(this._zod.def, { catchall: unknown() }));
  },
  strict() {
    return this.clone(mergeDefs(this._zod.def, { catchall: never() }));
  },
  strip() {
    return this.clone(mergeDefs(this._zod.def, { catchall: undefined }));
  },
  extend(incoming) {
    return extend(this, incoming);
  },
  safeExtend(incoming) {
    return safeExtend(this, incoming);
  },
  merge(other) {
    return merge(this, other);
  },
  pick(mask) {
    return pick(this, mask);
  },
  omit(mask) {
    return omit(this, mask);
  },
  partial(...args) {
    return partial(ZodOptional, this, args[0]);
  },
  exactPartial(...args) {
    return partial(ZodExactOptional, this, args[0], "exactPartial");
  },
  required(...args) {
    return required(ZodNonOptional, this, args[0]);
  }
});
function object(shape, params) {
  const def = {
    type: "object",
    shape: shape ?? {},
    ...normalizeParams(params)
  };
  return new ZodObject(def);
}
var ZodUnion = /* @__PURE__ */ $constructor("ZodUnion", (inst, def) => {
  $ZodUnion.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => unionProcessor(inst, ctx, json, params);
  inst.options = def.options;
});
function union(options, params) {
  return new ZodUnion({
    type: "union",
    options,
    ...normalizeParams(params)
  });
}
var ZodIntersection = /* @__PURE__ */ $constructor("ZodIntersection", (inst, def) => {
  $ZodIntersection.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => intersectionProcessor(inst, ctx, json, params);
});
function intersection(left, right) {
  return new ZodIntersection({
    type: "intersection",
    left,
    right
  });
}
var ZodEnum = /* @__PURE__ */ $constructor("ZodEnum", (inst, def) => {
  $ZodEnum.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => enumProcessor(inst, ctx, json, params);
  inst.enum = def.entries;
  inst.options = [...inst._zod.values];
  const keys = new Set(Object.keys(def.entries));
  inst.extract = (values, params) => {
    const newEntries = {};
    for (const value of values) {
      if (keys.has(value)) {
        newEntries[value] = def.entries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
  inst.exclude = (values, params) => {
    const newEntries = { ...def.entries };
    for (const value of values) {
      if (keys.has(value)) {
        delete newEntries[value];
      } else
        throw new Error(`Key ${value} not found in enum`);
    }
    return new ZodEnum({
      ...def,
      checks: [],
      ...normalizeParams(params),
      entries: newEntries
    });
  };
});
function _enum(values, params) {
  const entries = Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values;
  return new ZodEnum({
    type: "enum",
    entries,
    ...normalizeParams(params)
  });
}
var ZodLiteral = /* @__PURE__ */ $constructor("ZodLiteral", (inst, def) => {
  $ZodLiteral.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => literalProcessor(inst, ctx, json, params);
  inst.values = new Set(def.values);
  Object.defineProperty(inst, "value", {
    get() {
      if (def.values.length > 1) {
        throw new Error("This schema contains multiple valid literal values. Use `.values` instead.");
      }
      return def.values[0];
    }
  });
});
function literal(value, params) {
  return new ZodLiteral({
    type: "literal",
    values: Array.isArray(value) ? value : [value],
    ...normalizeParams(params)
  });
}
var ZodTransform = /* @__PURE__ */ $constructor("ZodTransform", (inst, def) => {
  _ensureDefaultMemoizer();
  $ZodTransform.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => transformProcessor(inst, ctx, json, params);
  inst._zod.parse = (payload, _ctx) => {
    if (_ctx.direction === "backward") {
      throw new $ZodEncodeError(inst.constructor.name);
    }
    payload.addIssue = (issue2) => {
      if (typeof issue2 === "string") {
        payload.issues.push(issue(issue2, payload.value, def));
      } else {
        const _issue = issue2;
        if (_issue.fatal)
          _issue.continue = false;
        _issue.code ?? (_issue.code = "custom");
        if (!("input" in _issue))
          _issue.input = payload.value;
        _issue.inst ?? (_issue.inst = inst);
        payload.issues.push(issue(_issue));
      }
    };
    const output = def.transform(payload.value, payload);
    if (output instanceof Promise) {
      return output.then((output) => {
        payload.value = output;
        return payload;
      });
    }
    payload.value = output;
    return payload;
  };
});
function transform(fn) {
  return new ZodTransform({
    type: "transform",
    transform: fn
  });
}
var ZodOptional = /* @__PURE__ */ $constructor("ZodOptional", (inst, def) => {
  $ZodOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function optional(innerType) {
  return new ZodOptional({
    type: "optional",
    innerType
  });
}
var ZodExactOptional = /* @__PURE__ */ $constructor("ZodExactOptional", (inst, def) => {
  $ZodExactOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => optionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function exactOptional(innerType) {
  return new ZodExactOptional({
    type: "optional",
    innerType
  });
}
var ZodNullable = /* @__PURE__ */ $constructor("ZodNullable", (inst, def) => {
  $ZodNullable.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nullableProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nullable(innerType) {
  return new ZodNullable({
    type: "nullable",
    innerType
  });
}
var ZodDefault = /* @__PURE__ */ $constructor("ZodDefault", (inst, def) => {
  $ZodDefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => defaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeDefault = inst.unwrap;
});
function _default(innerType, defaultValue) {
  return new ZodDefault({
    type: "default",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodPrefault = /* @__PURE__ */ $constructor("ZodPrefault", (inst, def) => {
  $ZodPrefault.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => prefaultProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function prefault(innerType, defaultValue) {
  return new ZodPrefault({
    type: "prefault",
    innerType,
    get defaultValue() {
      return typeof defaultValue === "function" ? defaultValue() : shallowClone(defaultValue);
    }
  });
}
var ZodNonOptional = /* @__PURE__ */ $constructor("ZodNonOptional", (inst, def) => {
  $ZodNonOptional.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => nonoptionalProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function nonoptional(innerType, params) {
  return new ZodNonOptional({
    type: "nonoptional",
    innerType,
    ...normalizeParams(params)
  });
}
var ZodCatch = /* @__PURE__ */ $constructor("ZodCatch", (inst, def) => {
  $ZodCatch.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => catchProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
  inst.removeCatch = inst.unwrap;
});
function _catch(innerType, catchValue) {
  return new ZodCatch({
    type: "catch",
    innerType,
    catchValue: typeof catchValue === "function" ? catchValue : constantCatch(catchValue)
  });
}
var ZodPipe = /* @__PURE__ */ $constructor("ZodPipe", (inst, def) => {
  $ZodPipe.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => pipeProcessor(inst, ctx, json, params);
  inst.in = def.in;
  inst.out = def.out;
});
function pipe(in_, out) {
  return new ZodPipe({
    type: "pipe",
    in: in_,
    out
  });
}
var ZodReadonly = /* @__PURE__ */ $constructor("ZodReadonly", (inst, def) => {
  $ZodReadonly.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => readonlyProcessor(inst, ctx, json, params);
  inst.unwrap = () => inst._zod.def.innerType;
});
function readonly(innerType) {
  return new ZodReadonly({
    type: "readonly",
    innerType
  });
}
var ZodCustom = /* @__PURE__ */ $constructor("ZodCustom", (inst, def) => {
  $ZodCustom.init(inst, def);
  ZodType.init(inst, def);
  inst._zod.processJSONSchema = (ctx, json, params) => customProcessor(inst, ctx, json, params);
});
function refine(fn, _params = {}) {
  return _refine(ZodCustom, fn, _params);
}
function superRefine(fn, params) {
  return _superRefine(fn, params);
}
// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/app-lifecycle/app-environment.ts
var SLOT = Symbol.for("orca.host.appEnvironment");

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-client-error.ts
class RemoteRuntimeClientError extends Error {
  code;
  data;
  pairingStage;
  closeCode;
  constructor(code, message, details) {
    super(message);
    this.name = "RemoteRuntimeClientError";
    this.code = code;
    this.data = details?.data;
    this.pairingStage = details?.pairingStage;
    this.closeCode = details?.closeCode;
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-pairing-protocol-limits.ts
var PAIRING_CODE_MAX_CHARACTERS = 128 * 1024;
var PAIRING_INPUT_MAX_CHARACTERS = PAIRING_CODE_MAX_CHARACTERS + 1024;
var PAIRING_ENDPOINT_MAX_CHARACTERS = 16 * 1024;
var PAIRING_DEVICE_TOKEN_MAX_CHARACTERS = 64 * 1024;
var PAIRING_PUBLIC_KEY_MAX_CHARACTERS = 4 * 1024;
var PAIRING_RELAY_URL_MAX_CHARACTERS = 2048;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/host-status/runtime-host-descriptor.ts
var RuntimeHostDescriptorSchema = object({
  installationId: string2().regex(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/),
  machineBinding: string2().regex(/^[A-Za-z0-9_-]{43}$/).optional()
});

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/schema/lazy-zod-schema.ts
var lazyResolvers = new WeakMap;
function lazyZodSchema(factory) {
  let materialized;
  let maskedInternals;
  const resolve = () => {
    if (materialized === undefined) {
      materialized = factory();
      const meta = globalRegistry.get(materialized);
      if (meta !== undefined) {
        globalRegistry.add(proxy, meta);
      }
    }
    return materialized;
  };
  const internals = (schema) => {
    if (maskedInternals === undefined) {
      maskedInternals = new Proxy(schema._zod, {
        get(target, prop) {
          if (prop === "processJSONSchema") {
            return;
          }
          return target[prop];
        },
        has(target, prop) {
          return prop === "processJSONSchema" ? false : Reflect.has(target, prop);
        }
      });
    }
    return maskedInternals;
  };
  const proxy = new Proxy({}, {
    get(_target, prop) {
      const schema = resolve();
      if (prop === "_zod") {
        return internals(schema);
      }
      const value = schema[prop];
      return typeof value === "function" ? value.bind(schema) : value;
    },
    has(_target, prop) {
      return Reflect.has(resolve(), prop);
    },
    ownKeys() {
      return Reflect.ownKeys(resolve());
    },
    getOwnPropertyDescriptor(_target, prop) {
      const descriptor = Reflect.getOwnPropertyDescriptor(resolve(), prop);
      return descriptor ? { ...descriptor, configurable: true } : undefined;
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(resolve());
    }
  });
  lazyResolvers.set(proxy, resolve);
  return proxy;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/mobile-relay-pairing-offer.ts
var PAIRING_OFFER_VERSION = 2;
var PairingScopeSchema = lazyZodSchema(() => _enum(["mobile", "runtime"]));
var BASE64URL_16_PATTERN = /^[A-Za-z0-9_-]{16}$/;
var BASE64URL_43_PATTERN = /^[A-Za-z0-9_-]{43}$/;
var MAX_INVITE_TTL_MS = 10 * 60 * 1000;
var INVITE_EXPIRY_CLOCK_SKEW_MS = 30 * 1000;
function isCanonicalHttpsOrigin(value) {
  if (value.length > PAIRING_RELAY_URL_MAX_CHARACTERS || new TextEncoder().encode(value).length > PAIRING_RELAY_URL_MAX_CHARACTERS) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && value === parsed.origin;
  } catch {
    return false;
  }
}
function isCanonicalBase64Key(value) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    return false;
  }
  try {
    const decoded = atob(value);
    return decoded.length === 32 && btoa(decoded) === value;
  } catch {
    return false;
  }
}
var PAIRING_RELAY_OFFER_FIELDS = {
  v: lazyZodSchema(() => literal(1)),
  directorUrl: lazyZodSchema(() => string2().min(1).refine(isCanonicalHttpsOrigin, "Expected canonical HTTPS origin")),
  cellUrl: lazyZodSchema(() => string2().min(1).refine(isCanonicalHttpsOrigin, "Expected canonical HTTPS origin")),
  assignmentEpoch: lazyZodSchema(() => number2().int().min(0).max(Number.MAX_SAFE_INTEGER)),
  relayHostId: lazyZodSchema(() => string2().regex(BASE64URL_16_PATTERN)),
  inviteToken: lazyZodSchema(() => string2().regex(BASE64URL_43_PATTERN)),
  e2eeFraming: lazyZodSchema(() => literal(2))
};
function createPairingOfferSchema(now = () => Date.now()) {
  const relaySchema = object({
    ...PAIRING_RELAY_OFFER_FIELDS,
    inviteExpiresAt: number2().int().refine((value) => {
      const currentTime = now();
      return value > currentTime && value <= currentTime + MAX_INVITE_TTL_MS + INVITE_EXPIRY_CLOCK_SKEW_MS;
    }, "Expected a future invite expiry no more than 10 minutes away")
  });
  return object({
    v: literal(PAIRING_OFFER_VERSION),
    endpoint: string2().min(1).max(PAIRING_ENDPOINT_MAX_CHARACTERS),
    deviceToken: string2().min(1).max(PAIRING_DEVICE_TOKEN_MAX_CHARACTERS),
    publicKeyB64: string2().min(1).max(PAIRING_PUBLIC_KEY_MAX_CHARACTERS),
    pairedDeviceId: string2().min(1).max(128).optional(),
    scope: PairingScopeSchema.optional(),
    relay: relaySchema.optional(),
    hostDescriptor: RuntimeHostDescriptorSchema.optional().catch(undefined)
  }).superRefine((offer, ctx) => {
    if (offer.relay && offer.scope === "runtime") {
      ctx.addIssue({
        code: "custom",
        path: ["relay"],
        message: "Relay is invalid for runtime scope"
      });
    }
    if (offer.relay && !isCanonicalBase64Key(offer.publicKeyB64)) {
      ctx.addIssue({
        code: "custom",
        path: ["publicKeyB64"],
        message: "Relay offers require a canonical 32-byte public key"
      });
    }
  });
}
var PairingOfferSchema = lazyZodSchema(() => createPairingOfferSchema());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/runtime-relay-endpoint.ts
var RELAY_ENDPOINT_PREFIX = "orca-relay:";
var RuntimeRelayReachSchema = lazyZodSchema(() => object({
  cellUrl: PAIRING_RELAY_OFFER_FIELDS.cellUrl,
  relayHostId: PAIRING_RELAY_OFFER_FIELDS.relayHostId,
  inviteToken: PAIRING_RELAY_OFFER_FIELDS.inviteToken,
  inviteExpiresAt: number2().int(),
  directorUrl: PAIRING_RELAY_OFFER_FIELDS.directorUrl.optional(),
  assignmentEpoch: PAIRING_RELAY_OFFER_FIELDS.assignmentEpoch.optional()
}));
function isRuntimeRelayEndpoint(endpoint) {
  return endpoint.startsWith(RELAY_ENDPOINT_PREFIX);
}
function relayOnlyEndpointRefusal(endpoint) {
  return isRuntimeRelayEndpoint(endpoint) ? new RemoteRuntimeClientError("remote_runtime_unavailable", "This server is reached only over Relay, and its Relay link is not open.") : null;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/json-stream/node-bounded-json-stringify.ts
class JsonStringifyByteLimitError extends Error {
  observedBytes;
  maxBytes;
  constructor(observedBytes, maxBytes) {
    super(`JSON output exceeds ${maxBytes} bytes`);
    this.observedBytes = observedBytes;
    this.maxBytes = maxBytes;
    this.name = "JsonStringifyByteLimitError";
  }
}
function jsonStringBytes(value) {
  let bytes = 2;
  for (let index = 0;index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 34 || code === 92 || code === 8 || code === 9 || code === 10 || code === 12 || code === 13) {
      bytes += 2;
    } else if (code < 32) {
      bytes += 6;
    } else if (code <= 127) {
      bytes += 1;
    } else if (code <= 2047) {
      bytes += 2;
    } else if (code >= 55296 && code <= 56319) {
      const next = value.charCodeAt(index + 1);
      if (next >= 56320 && next <= 57343) {
        bytes += 4;
        index += 1;
      } else {
        bytes += 6;
      }
    } else if (code >= 56320 && code <= 57343) {
      bytes += 6;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
function normalizedJsonValue(value, container) {
  const tag = value !== null && typeof value === "object" ? Object.prototype.toString.call(value) : "";
  if (tag === "[object Number]" || tag === "[object String]" || tag === "[object Boolean]") {
    return value.valueOf();
  }
  if (value === undefined || typeof value === "function" || typeof value === "symbol") {
    return Array.isArray(container) ? null : undefined;
  }
  return value;
}
function primitiveJsonBytes(value) {
  if (value === null) {
    return 4;
  }
  if (typeof value === "string") {
    return jsonStringBytes(value);
  }
  if (typeof value === "boolean") {
    return value ? 4 : 5;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value).length : 4;
  }
  return null;
}
function rawJsonBytes(value) {
  const isRawJSON = JSON.isRawJSON;
  if (!isRawJSON?.(value)) {
    return null;
  }
  const rawJSON = value.rawJSON;
  return typeof rawJSON === "string" ? Buffer.byteLength(rawJSON, "utf8") : null;
}
function normalizedJsonIndent(space) {
  if (typeof space === "number") {
    const width = Number.isNaN(space) || space <= 0 ? 0 : Math.min(10, Math.trunc(space));
    return " ".repeat(width);
  }
  return typeof space === "string" ? space.slice(0, 10) : "";
}
function stringifyJsonWithinByteLimit(value, maxBytes, space) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("JSON byte limit must be a non-negative safe integer");
  }
  let bytes = 0;
  let root = true;
  const emittedProperties = new WeakMap;
  const containerDepths = new WeakMap;
  const indent = normalizedJsonIndent(space);
  const indentBytes = Buffer.byteLength(indent, "utf8");
  const addBytes = (count) => {
    bytes += count;
    if (bytes > maxBytes) {
      throw new JsonStringifyByteLimitError(bytes, maxBytes);
    }
  };
  const serialized = JSON.stringify(value, function(key, rawValue) {
    const normalized = normalizedJsonValue(rawValue, this);
    const isRoot = root;
    root = false;
    if (normalized === undefined) {
      return;
    }
    if (!isRoot) {
      const emitted = emittedProperties.get(this) ?? 0;
      const parentDepth = containerDepths.get(this) ?? 0;
      if (indentBytes > 0) {
        if (emitted === 0) {
          addBytes(2 + indentBytes * (parentDepth * 2 + 1));
        } else {
          addBytes(2 + indentBytes * (parentDepth + 1));
        }
      } else if (emitted > 0) {
        addBytes(1);
      }
      if (!Array.isArray(this)) {
        addBytes(jsonStringBytes(key) + 1 + (indentBytes > 0 ? 1 : 0));
      }
      emittedProperties.set(this, emitted + 1);
    }
    const encodedBytes = rawJsonBytes(normalized) ?? primitiveJsonBytes(normalized);
    if (encodedBytes !== null) {
      addBytes(encodedBytes);
    } else if (normalized !== null && typeof normalized === "object") {
      addBytes(2);
      emittedProperties.set(normalized, 0);
      const parentDepth = isRoot ? -1 : containerDepths.get(this) ?? 0;
      containerDepths.set(normalized, parentDepth + 1);
    }
    return normalized;
  }, space);
  if (serialized === undefined) {
    throw new TypeError("JSON value is not serializable");
  }
  const actualBytes = Buffer.byteLength(serialized, "utf8");
  if (actualBytes > maxBytes) {
    throw new JsonStringifyByteLimitError(actualBytes, maxBytes);
  }
  return { serialized, byteLength: actualBytes };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-memory-limits.ts
var REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES = 4 * 1024 * 1024;
var REMOTE_RUNTIME_MAX_INBOUND_FRAME_BYTES = 1024 * 1024;
var REMOTE_RUNTIME_MAX_SEALING_OVERHEAD_BYTES = 128;
var REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES = Math.floor(REMOTE_RUNTIME_MAX_INBOUND_FRAME_BYTES / 4) * 3 - REMOTE_RUNTIME_MAX_SEALING_OVERHEAD_BYTES;
var REMOTE_RUNTIME_MAX_FILE_WRITE_CONTENT_BYTES = 720 * 1024;
var REMOTE_RUNTIME_MAX_WEBSOCKET_FRAME_BYTES = 8 * 1024 * 1024 + 64;
var REMOTE_RUNTIME_MAX_SUBSCRIPTIONS = 256;
var REMOTE_RUNTIME_MAX_SUBSCRIPTION_PARAM_BYTES = 1024 * 1024;
var REMOTE_RUNTIME_MAX_RETAINED_SUBSCRIPTION_BYTES = 16 * 1024 * 1024;
var REMOTE_RUNTIME_MAX_PENDING_REQUESTS = 256;
var REMOTE_RUNTIME_MAX_PENDING_RPC_BYTES = 32 * 1024 * 1024;
var REMOTE_RUNTIME_MAX_PROCESS_PENDING_REQUESTS = REMOTE_RUNTIME_MAX_PENDING_REQUESTS * 2;
var REMOTE_RUNTIME_MAX_PROCESS_PENDING_RPC_BYTES = REMOTE_RUNTIME_MAX_PENDING_RPC_BYTES * 2;
var REMOTE_RUNTIME_MAX_READY_WAITERS = REMOTE_RUNTIME_MAX_PENDING_REQUESTS + REMOTE_RUNTIME_MAX_SUBSCRIPTIONS;
var REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES = 8 * 1024 * 1024;
var REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES = 82;
var REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_PAYLOAD_BYTES = REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES - REMOTE_RUNTIME_E2EE_V2_FRAME_OVERHEAD_BYTES;
function serializeRemoteRuntimePayload(value, maxBytes = REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES) {
  try {
    return stringifyJsonWithinByteLimit(value, maxBytes).serialized;
  } catch (error) {
    if (error instanceof JsonStringifyByteLimitError) {
      throw new RemoteRuntimeClientError("invalid_argument", `Remote runtime JSON payload exceeds ${maxBytes} bytes.`);
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new RemoteRuntimeClientError("invalid_argument", `Remote runtime JSON payload could not be serialized: ${message}`);
  }
}
function serializeRemoteRuntimeRpcRequest(args) {
  return serializeRemoteRuntimePayload({
    id: args.requestId,
    ...args.idlePassive ? { idlePassive: true } : {},
    ...args.binaryChannel === undefined ? {} : { binaryChannel: args.binaryChannel },
    deviceToken: args.deviceToken,
    method: args.method,
    params: args.params,
    orchestrationCapability: args.envelope?.orchestrationCapability,
    orchestrationContractVersion: args.envelope?.orchestrationContractVersion,
    orchestrationRequestId: args.envelope?.orchestrationRequestId,
    orchestrationPeerRun: args.envelope?.orchestrationPeerRun,
    compatibilityInvocationId: args.envelope?.compatibilityInvocationId,
    orchestrationCompatibilityEvidence: args.envelope?.orchestrationCompatibilityEvidence,
    ...args.envelope?.executionHost ? { executionHost: args.envelope.executionHost } : {}
  }, args.maxBytes);
}
function retainedRemoteRuntimeJsonStringBytes(value) {
  return value.length * 3;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/runtime-binary-channel.ts
var BINARY_CHANNEL_HEADER_BYTES = 8;
var MAX_CLIENT_CHANNEL_PAYLOAD_BYTES = REMOTE_RUNTIME_MAX_INBOUND_FRAME_BYTES - REMOTE_RUNTIME_MAX_SEALING_OVERHEAD_BYTES - BINARY_CHANNEL_HEADER_BYTES;
var MAX_HOST_CHANNEL_PAYLOAD_BYTES = REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_PAYLOAD_BYTES - BINARY_CHANNEL_HEADER_BYTES;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/control/remote-runtime-shared-control-binary-channels.ts
var EMPTY = new Uint8Array;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/rpc/runtime-rpc-envelope.ts
var MetaSuccess = lazyZodSchema(() => object({
  runtimeId: string2()
}).strip());
var MetaFailure = lazyZodSchema(() => object({
  runtimeId: union([string2(), _null3()])
}).strip().optional());
var Success = lazyZodSchema(() => object({
  id: string2(),
  ok: literal(true),
  result: unknown(),
  _meta: MetaSuccess
}).strip());
var Failure = lazyZodSchema(() => object({
  id: string2(),
  ok: literal(false),
  error: object({
    code: string2(),
    message: string2(),
    data: unknown().optional()
  }).strip(),
  _meta: MetaFailure
}).strip());
var Keepalive = lazyZodSchema(() => object({
  _keepalive: literal(true)
}).strip());
var RuntimeRpcEnvelopeSchema = lazyZodSchema(() => union([Success, Failure, Keepalive]));
var ExpectedRuntimeSourceSchema = lazyZodSchema(() => object({
  sourceId: string2().min(1).max(4096),
  runtimeId: string2().min(1).max(4096)
}));
function isKeepaliveFrame(frame) {
  return typeof frame === "object" && frame !== null && "_keepalive" in frame && frame._keepalive === true;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/json-stream/json-text-structure-limit.ts
class JsonTextStructureCapacityError extends Error {
  resource;
  limit;
  constructor(resource, limit) {
    super(resource === "structuralTokens" ? `JSON structure exceeds ${limit} tokens` : `JSON nesting exceeds ${limit} levels`);
    this.resource = resource;
    this.limit = limit;
    this.name = "JsonTextStructureCapacityError";
  }
}
function assertJsonTextStructureWithinLimits(content, limits) {
  new JsonTextStructureValidator(limits).consume(content);
}

class JsonTextStructureValidator {
  limits;
  structuralTokens = 0;
  depth = 0;
  maximumDepth = 0;
  inString = false;
  escaped = false;
  constructor(limits) {
    this.limits = limits;
    assertLimit(limits.structuralTokens);
    assertLimit(limits.nestingDepth);
  }
  consume(content) {
    let linearString = false;
    for (let index = 0;index < content.length; index += 1) {
      const character = content[index];
      if (this.inString) {
        if (this.escaped) {
          this.escaped = false;
          continue;
        }
        if (!linearString) {
          const quote = content.indexOf('"', index);
          const end = quote === -1 ? content.length : quote;
          let backslashes = 0;
          for (let at = end - 1;at >= index && content[at] === "\\"; at -= 1) {
            backslashes++;
          }
          if (quote === -1) {
            this.escaped = backslashes % 2 !== 0;
            return;
          }
          index = quote;
          if (backslashes % 2 === 0) {
            this.inString = false;
          } else {
            linearString = true;
          }
          continue;
        }
        if (character === "\\") {
          this.escaped = true;
        } else if (character === '"') {
          this.inString = false;
          linearString = false;
        }
        continue;
      }
      if (character === '"') {
        this.inString = true;
        continue;
      }
      if (!isStructuralToken(character)) {
        continue;
      }
      this.structuralTokens++;
      if (this.structuralTokens > this.limits.structuralTokens) {
        throw new JsonTextStructureCapacityError("structuralTokens", this.limits.structuralTokens);
      }
      if (character === "{" || character === "[") {
        this.depth++;
        this.maximumDepth = Math.max(this.maximumDepth, this.depth);
        if (this.depth > this.limits.nestingDepth) {
          throw new JsonTextStructureCapacityError("nestingDepth", this.limits.nestingDepth);
        }
      } else if (character === "}" || character === "]") {
        this.depth = Math.max(0, this.depth - 1);
      }
    }
  }
  usage() {
    return { structuralTokens: this.structuralTokens, nestingDepth: this.maximumDepth };
  }
}
function assertLimit(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("JSON structure limits must be non-negative safe integers");
  }
}
function isStructuralToken(character) {
  return character === "{" || character === "}" || character === "[" || character === "]" || character === "," || character === ":";
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-frames.ts
var REMOTE_RUNTIME_JSON_STRUCTURE_LIMITS = {
  structuralTokens: 256 * 1024,
  nestingDepth: 64
};
function parseRemoteRuntimeJsonText(content) {
  assertJsonTextStructureWithinLimits(content, REMOTE_RUNTIME_JSON_STRUCTURE_LIMITS);
  return JSON.parse(content);
}
var REMOTE_RUNTIME_REPLY_JSON_STRUCTURE_LIMITS = {
  structuralTokens: 512 * 1024,
  nestingDepth: 64
};
function parseRemoteRuntimeReplyText(content) {
  assertJsonTextStructureWithinLimits(content, REMOTE_RUNTIME_REPLY_JSON_STRUCTURE_LIMITS);
  return JSON.parse(content);
}
function remoteRuntimeUnavailableError(message = "Remote Orca runtime closed the connection.") {
  return new RemoteRuntimeClientError("remote_runtime_unavailable", message);
}
var JSON_STRUCTURE_LIMIT_REASON = "json_structure_limit";
function unparsedRemoteRuntimeFrameError(parseError, details) {
  const tooLarge = parseError instanceof JsonTextStructureCapacityError;
  return new RemoteRuntimeClientError("invalid_runtime_response", "Remote Orca runtime returned an invalid response frame.", { ...details, ...tooLarge ? { data: { reason: JSON_STRUCTURE_LIMIT_REASON } } : {} });
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/paired-runtime-connection.ts
function pairedRuntimeConnectionToken(connection) {
  return connection.credential.kind === "token" ? connection.credential.deviceToken : "";
}
function pairedRuntimeConnectionIdentity(connection) {
  return connection.credential.kind === "token" ? connection.credential.deviceToken : `device-key:${connection.credential.deviceId}`;
}
function pairedRuntimeConnectionViewIdentity(connection) {
  const view = connection.credential.teammateView;
  const identity = pairedRuntimeConnectionIdentity(connection);
  return view ? `${identity}
view:${view.botId ?? ""}:${view.accountId}` : identity;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/control/remote-runtime-one-link.ts
var links = new Map;
var keysByEnvironment = new Map;
var testLinkOwnerOf = new WeakMap;
function linkKey(connection) {
  return `${connection.endpoint}
${connection.hostPublicKeyB64}
${pairedRuntimeConnectionViewIdentity(connection)}`;
}
function remoteRuntimeOneLinkFor(connection) {
  return links.get(linkKey(connection))?.() ?? null;
}
async function sendRemoteRuntimeRequestOnOneLink(link, call) {
  let params = call.params;
  let statusSocket = null;
  if (call.validateStatus || call.requestSelection) {
    const status = await link.request("status.get", undefined, call.timeoutMs, undefined, call.signal, { beforeSend: () => void (statusSocket = link.socketGeneration.peek()) });
    call.validateStatus?.(status);
    if (call.requestSelection) {
      params = call.requestSelection.paramsForStatus(status.ok ? status.result : undefined);
    }
  }
  const sent = link.request(call.method, params, call.timeoutMs, call.envelope, call.signal, {
    prepareRequest: call.prepareRequest,
    prepareGuard: call.prepareGuard,
    responseTimeoutMs: call.responseTimeoutMs,
    beforeSend: () => {
      if (statusSocket !== null && link.socketGeneration.peek() !== statusSocket) {
        throw remoteRuntimeUnavailableError("Remote runtime connection changed before sending.");
      }
      call.requestSelection?.onDispatch?.();
    }
  });
  return await sent;
}
function refuseRelayOnlyHostWithoutLink(connection) {
  const refusal = relayOnlyEndpointRefusal(connection.endpoint);
  if (refusal) {
    throw refusal;
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-own-socket.ts
import WebSocket from "ws";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/concurrency/promise-settlement-waiters.ts
var sharedWaiters = new WeakMap;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/concurrency/abort-signal-reason.ts
var normalizedAbortReasons = new WeakMap;
function abortSignalReason(signal) {
  if (signal.reason instanceof Error) {
    return signal.reason;
  }
  let reason = normalizedAbortReasons.get(signal);
  if (!reason) {
    reason = Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
    normalizedAbortReasons.set(signal, reason);
  }
  return reason;
}
function throwIfSignalAborted(signal) {
  if (signal?.aborted) {
    throw abortSignalReason(signal);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/agent-session/agent-session-attachment-upload-stream.ts
var ATTACHMENT_STREAM_FRAME_BYTES = 256 * 1024;
var ATTACHMENT_STREAM_WINDOW_FRAMES = 8;
var ATTACHMENT_STREAM_WINDOW_BYTES = ATTACHMENT_STREAM_WINDOW_FRAMES * ATTACHMENT_STREAM_FRAME_BYTES;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/agent-session/background-tasks/agent-session-background-task-child-views-capability.ts
var AGENT_SESSION_BACKGROUND_TASK_CHILD_VIEWS_CAPABILITY = "agent-session.background-task-child-views.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/agent-session/capabilities/agent-session-runtime-capabilities.ts
var AGENT_SESSION_BOUNDARY_RUNTIME_CAPABILITY = "agent-session.session-boundary.v1";
var AGENT_SESSION_TURN_ITEM_CAPABILITY = "agent-session.turn-item.v1";
var AGENT_SESSION_BACKGROUND_TASK_STOP_CAPABILITY = "agent-session.background-task-stop.v1";
var AGENT_SESSION_BACKGROUND_TASK_ROW_STOP_CAPABILITY = "agent-session.background-task-row-stop.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/automations/automation-runtime-capabilities.ts
var AUTOMATION_OWNER_FENCING_RUNTIME_CAPABILITY = "automation.owner-fencing.v1";
var AUTOMATION_CREATE_IDEMPOTENCY_RUNTIME_CAPABILITY = "automation.create-idempotency.v1";
var AUTOMATION_RUNTIME_CLIENT_CAPABILITIES = [
  AUTOMATION_OWNER_FENCING_RUNTIME_CAPABILITY,
  AUTOMATION_CREATE_IDEMPOTENCY_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/workspace-attachments/workspace-attachment-capabilities.ts
var WORKTREE_LINKED_ITEMS_RUNTIME_CAPABILITY = "worktree.linked-items.v1";
var WORKTREE_LINKED_ITEMS_DELTA_RUNTIME_CAPABILITY = "worktree.linked-items-delta.v1";
var WORKSPACE_ATTACHMENT_RUNTIME_CAPABILITIES = [
  WORKTREE_LINKED_ITEMS_RUNTIME_CAPABILITY,
  WORKTREE_LINKED_ITEMS_DELTA_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/sidebar-list/feed/sidebar-inputs-switch.ts
var ORCA_SIDEBAR_INPUTS_IS_MAIN = typeof ORCA_SIDEBAR_INPUTS !== "undefined" && ORCA_SIDEBAR_INPUTS === "main";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/worktree-runtime-capabilities.ts
var WORKTREE_RENAME_ERROR_DISMISS_RUNTIME_CAPABILITY = "worktree.rename-error-dismiss.v1";
var WORKTREE_AUTO_NAME_ACTIONS_RUNTIME_CAPABILITY = "worktree.auto-name-actions.v1";
var WORKTREE_OPEN_EXISTING_BRANCH_RUNTIME_CAPABILITY = "worktree.open-existing-branch.v1";
var WORKTREE_OPEN_EXISTING_BRANCH_V2_RUNTIME_CAPABILITY = "worktree.open-existing-branch.v2";
var WORKTREE_OPEN_EXISTING_BRANCH_V2_REQUEST_RUNTIME_CAPABILITY = "worktree.open-existing-branch.v2-request.v1";
var PROJECT_HOST_SETUP_RUNTIME_CAPABILITY = "project-host-setup.v1";
var PROJECT_HOST_SETUP_HOST_TARGET_RUNTIME_CAPABILITY = "project-host-setup.host-target.v1";
var WORKSPACE_RUN_CONTEXT_RUNTIME_CAPABILITY = "workspace-run-context.v1";
var WORKTREE_PROVISIONED_ROOT_RUNTIME_CAPABILITY = "worktree.provisioned-root.v1";
var WORKTREE_LINKED_WORK_ITEM_CONTEXT_RUNTIME_CAPABILITY = "worktree.linked-work-item-context.v1";
var WORKTREE_GITHUB_PR_SUPPRESSION_RUNTIME_CAPABILITY = "worktree.github-pr-suppression.v1";
var REPO_SEARCH_QUALIFIED_REFS_RUNTIME_CAPABILITY = "repo.search-qualified-refs.v1";
var REPO_SEARCH_CANONICAL_REFS_RUNTIME_CAPABILITY = "repo.search-canonical-refs.v1";
var FOLDER_WORKSPACE_PATH_STATUS_RUNTIME_CAPABILITY = "folder-workspace.path-status.v1";
var FOLDER_WORKSPACE_UNIQUE_ID_MUTATION_RUNTIME_CAPABILITY = "folder-workspace.unique-id-mutation.v1";
var WORKTREE_CREATE_IDEMPOTENCY_RUNTIME_CAPABILITY = "worktree.create-idempotency.v1";
var WORKTREE_CREATE_REPLAY_ONLY_RUNTIME_CAPABILITY = "worktree.create-replay-only.v1";
var WORKTREE_CREATE_HOST_OWNED_SETTINGS_RUNTIME_CAPABILITY = "worktree.create.host-owned-settings.v1";
var WORKTREE_REMOVE_BRANCH_POLICY_RUNTIME_CAPABILITY = "worktree.remove-branch-policy.v1";
var WORKTREE_REMOVE_REPLY_BEFORE_CALLER_STOP_RUNTIME_CAPABILITY = "worktree.remove-reply-before-caller-stop.v1";
var WORKTREE_ARCHIVE_FAILURE_BLOCKING_RUNTIME_CAPABILITY = "worktree.archive-failure-blocking.v1";
var WORKTREE_VISIBILITY_DEFAULTS_RUNTIME_CAPABILITY = "worktree.visibility-defaults.v1";
var WORKTREE_VISIBILITY_SOURCE_DEFAULTS_RUNTIME_CAPABILITY = "worktree.visibility-source-defaults.v1";
var WORKTREE_CLIENT_AUTOMATION_PROVENANCE_RUNTIME_CAPABILITY = "worktree.create.client-automation-provenance.v1";
var WORKTREE_CREATE_AGENT_OPTIONS_RUNTIME_CAPABILITY = "worktree.create-agent-options.v1";
var WORKTREE_CROSS_STORE_LINEAGE_RUNTIME_CAPABILITY = "worktree.lineage.crossMachine";
var WORKTREE_SET_FOLDER_PARENT_RUNTIME_CAPABILITY = "worktree.set.folder-parent.v1";
var WORKSPACE_SELECTOR_FOLDER_MATCH_RUNTIME_CAPABILITY = "workspace-selector.folder-match.v1";
var WORKTREE_RUN_APPROVED_SETUP_RUNTIME_CAPABILITY = "worktree.run-approved-setup.v1";
var WORKTREE_FOLDER_SETUP_RUNTIME_CAPABILITY = "worktree.folder-setup.v1";
var PROJECT_GROUP_FOLDER_SETUP_RUNTIME_CAPABILITY = "projectGroup.folder-setup.v1";
var PROJECT_GROUP_FOLDER_ARCHIVE_RUNTIME_CAPABILITY = "projectGroup.folder-archive.v1";
var WORKTREE_CREATE_EXACT_NAME_RUNTIME_CAPABILITY = "worktree.create.exact-name.v1";
var WORKTREE_ROWS_CHANGED_EVENT_RUNTIME_CAPABILITY = "worktree.rows-changed-event.v1";
var WORKTREE_RUNTIME_CAPABILITIES = [
  WORKTREE_CREATE_AGENT_OPTIONS_RUNTIME_CAPABILITY,
  WORKTREE_RENAME_ERROR_DISMISS_RUNTIME_CAPABILITY,
  WORKTREE_AUTO_NAME_ACTIONS_RUNTIME_CAPABILITY,
  WORKTREE_OPEN_EXISTING_BRANCH_RUNTIME_CAPABILITY,
  WORKTREE_OPEN_EXISTING_BRANCH_V2_RUNTIME_CAPABILITY,
  WORKTREE_OPEN_EXISTING_BRANCH_V2_REQUEST_RUNTIME_CAPABILITY,
  PROJECT_HOST_SETUP_RUNTIME_CAPABILITY,
  PROJECT_HOST_SETUP_HOST_TARGET_RUNTIME_CAPABILITY,
  WORKSPACE_RUN_CONTEXT_RUNTIME_CAPABILITY,
  WORKTREE_PROVISIONED_ROOT_RUNTIME_CAPABILITY,
  WORKTREE_LINKED_WORK_ITEM_CONTEXT_RUNTIME_CAPABILITY,
  ...WORKSPACE_ATTACHMENT_RUNTIME_CAPABILITIES,
  WORKTREE_GITHUB_PR_SUPPRESSION_RUNTIME_CAPABILITY,
  REPO_SEARCH_QUALIFIED_REFS_RUNTIME_CAPABILITY,
  FOLDER_WORKSPACE_PATH_STATUS_RUNTIME_CAPABILITY,
  FOLDER_WORKSPACE_UNIQUE_ID_MUTATION_RUNTIME_CAPABILITY,
  WORKTREE_CREATE_IDEMPOTENCY_RUNTIME_CAPABILITY,
  WORKTREE_CREATE_REPLAY_ONLY_RUNTIME_CAPABILITY,
  WORKTREE_CREATE_HOST_OWNED_SETTINGS_RUNTIME_CAPABILITY,
  WORKTREE_ARCHIVE_FAILURE_BLOCKING_RUNTIME_CAPABILITY,
  WORKTREE_REMOVE_BRANCH_POLICY_RUNTIME_CAPABILITY,
  WORKTREE_REMOVE_REPLY_BEFORE_CALLER_STOP_RUNTIME_CAPABILITY,
  WORKTREE_VISIBILITY_DEFAULTS_RUNTIME_CAPABILITY,
  WORKTREE_VISIBILITY_SOURCE_DEFAULTS_RUNTIME_CAPABILITY,
  WORKTREE_CLIENT_AUTOMATION_PROVENANCE_RUNTIME_CAPABILITY,
  WORKTREE_CROSS_STORE_LINEAGE_RUNTIME_CAPABILITY,
  WORKTREE_SET_FOLDER_PARENT_RUNTIME_CAPABILITY,
  WORKSPACE_SELECTOR_FOLDER_MATCH_RUNTIME_CAPABILITY,
  WORKTREE_RUN_APPROVED_SETUP_RUNTIME_CAPABILITY,
  WORKTREE_FOLDER_SETUP_RUNTIME_CAPABILITY,
  PROJECT_GROUP_FOLDER_SETUP_RUNTIME_CAPABILITY,
  PROJECT_GROUP_FOLDER_ARCHIVE_RUNTIME_CAPABILITY,
  WORKTREE_CREATE_EXACT_NAME_RUNTIME_CAPABILITY,
  ...ORCA_SIDEBAR_INPUTS_IS_MAIN ? [] : [WORKTREE_ROWS_CHANGED_EVENT_RUNTIME_CAPABILITY]
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/session-tabs-runtime-capabilities.ts
var SESSION_TAB_CLOSE_INTENT_RUNTIME_CAPABILITY = "session-tabs.close-intent.v1";
var SESSION_TABS_AUTHORITATIVE_INVENTORY_RUNTIME_CAPABILITY = "session-tabs.authoritative-inventory.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/quick-commands/terminal-quick-command-capabilities.ts
var TERMINAL_QUICK_COMMANDS_RUNTIME_CAPABILITY = "terminal.quick-commands.v1";
var TERMINAL_QUICK_COMMAND_LONG_PROMPTS_RUNTIME_CAPABILITY = "terminal.quick-commands.long-prompts.v1";
var TERMINAL_QUICK_COMMAND_LARGE_LISTS_RUNTIME_CAPABILITY = "terminal.quick-commands.large-lists.v1";
var TERMINAL_QUICK_COMMAND_RUNTIME_CAPABILITIES = [
  TERMINAL_QUICK_COMMANDS_RUNTIME_CAPABILITY,
  TERMINAL_QUICK_COMMAND_LONG_PROMPTS_RUNTIME_CAPABILITY,
  TERMINAL_QUICK_COMMAND_LARGE_LISTS_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/skills/capabilities/skill-install-capability.ts
var SKILL_INSTALL_RESULT_V2_CAPABILITY = "skills.install-result.v2";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/account-runtime-capabilities.ts
var CLAUDE_RESET_GRANT_RUNTIME_CAPABILITY = "accounts.claude-reset-grant.v1";
var USAGE_CREDENTIALS_RUNTIME_CAPABILITY = "accounts.usage-credentials.v1";
var USAGE_POLLER_REQUIRED_CAPABILITIES = new Set([
  USAGE_CREDENTIALS_RUNTIME_CAPABILITY,
  CLAUDE_RESET_GRANT_RUNTIME_CAPABILITY
]);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/agent-launch/contracts/agent-launch-runtime-capability.ts
var AGENT_LAUNCH_RUNTIME_CAPABILITY = "agent.launch.v2";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/execution-host/execution-host.ts
var LOCAL_EXECUTION_HOST_ID = "local";
var LOCAL_PARSED_EXECUTION_HOST = Object.freeze({
  kind: "local",
  id: LOCAL_EXECUTION_HOST_ID
});
var parsedExecutionHostCache = new Map;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/bot-runtime-capabilities.ts
var BOTS_ITEM_WAITING_CAPABILITY = "bots.item-waiting.v1";
var BOTS_PERSISTENT_NEEDS_YOU_CAPABILITY = "bots.persistent-needs-you.v1";
var ITEM_WAIT_ENDED_CAPABILITY = "items.wait-ended.v1";
var BOTS_ITEM_REASSIGN_CAPABILITY = "bots.item-reassign.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/device-key-capability.ts
var E2EE_V2_TOKEN_CAPABILITIES_RUNTIME_CAPABILITY = "pairing.e2ee-v2-token-capabilities.v1";
var E2EE_V2_AES256GCM_RUNTIME_CAPABILITY = "pairing.e2ee-v2-aes256gcm.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-write/staged-file-save.ts
var STAGED_FILE_SAVE_METHODS = {
  begin: "files.saveBegin",
  chunk: "files.saveChunk",
  commit: "files.saveCommit",
  abort: "files.saveAbort"
};
var STAGED_FILE_UPLOAD_METHODS = {
  begin: "files.uploadBegin",
  chunk: STAGED_FILE_SAVE_METHODS.chunk,
  commit: "files.uploadCommit",
  abort: STAGED_FILE_SAVE_METHODS.abort
};
var STAGED_FILE_SAVE_CHUNK_BYTES = 384 * 1024;
var STAGED_FILE_SAVE_LIMITS = {
  maxBytesPerSave: 50 * 1024 * 1024,
  maxSavesPerConnection: 2,
  maxBytesPerConnection: 100 * 1024 * 1024,
  maxSavesPerHost: 8,
  idleMs: 2 * 60 * 1000
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-write/file-bytes-write.ts
var FILE_BYTES_WRITE_CHUNK_BYTES = 384 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/app-lifecycle/presence/desktop-client-presence.ts
var NOTIFICATIONS_DESKTOP_PRESENCE_RUNTIME_CAPABILITY = "notifications.desktop-presence.v1";
var DESKTOP_PRESENCE_REPORT_INTERVAL_MS = 30000;
var DESKTOP_PRESENCE_TTL_MS = 3 * DESKTOP_PRESENCE_REPORT_INTERVAL_MS;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/paired-desktop-mobile-offer-contract.ts
var PAIRED_DESKTOP_MOBILE_OFFER_RUNTIME_CAPABILITY = "pairing.paired-desktop-mobile-offers.v1";
var DesktopOpenMobilePairingParamsSchema = lazyZodSchema(() => object({ environmentId: string2().min(1).max(256).optional() }).strict());
var PairedDesktopCreateMobileOfferParamsSchema = lazyZodSchema(() => object({
  connectionMode: _enum(["automatic", "local-only"]),
  rotate: boolean2().optional()
}).strict());
var PairedDesktopRevokeMobileParamsSchema = lazyZodSchema(() => object({ deviceId: string2().min(1).max(256) }).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/delegated-mobile-device-contract.ts
var DELEGATED_MOBILE_DEVICES_RUNTIME_CAPABILITY = "pairing.delegated-mobile-devices.v1";
var DELEGATED_MOBILE_DEVICE_SYNC_ORIGIN_RUNTIME_CAPABILITY = "pairing.delegated-mobile-devices-origin.v1";
var DELEGATED_RUNTIME_DEVICES_RUNTIME_CAPABILITY = "pairing.delegated-runtime-devices.v1";
var DELEGATED_MOBILE_DEVICE_SYNC_MAX_PHONES = 32;
var DELEGATED_PHONE_NAME_MAX_CHARS = 128;
var DelegatedPhoneSchema = lazyZodSchema(() => object({
  phoneKey: string2().min(1).max(128),
  name: string2().min(1).max(DELEGATED_PHONE_NAME_MAX_CHARS),
  scope: literal("runtime").optional(),
  browser: literal(true).optional()
}).strict());
var DelegatedMobileDeviceSyncParamsSchema = lazyZodSchema(() => object({
  phones: array(DelegatedPhoneSchema).max(DELEGATED_MOBILE_DEVICE_SYNC_MAX_PHONES).refine((phones) => new Set(phones.map((phone) => phone.phoneKey)).size === phones.length, {
    message: "duplicate phoneKey"
  }),
  clientInstanceId: string2().min(1).max(128).optional()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/delegated-phone-server-offer-contract.ts
var DELEGATED_PHONE_SERVER_OFFER_RUNTIME_CAPABILITY = "pairing.delegated-phone-server-offers.v1";
var DelegatedPhoneServerOfferParamsSchema = lazyZodSchema(() => object({
  connectionMode: _enum(["automatic", "local-only"]).optional()
}).strict());

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/relay/mobile-desktop-relay-contract.ts
var MOBILE_DESKTOP_RELAY_RUNTIME_CAPABILITY = "mobile.desktop-relay.v1";
var MOBILE_RELAY_HOST_WORKTREE_DELTAS_RUNTIME_CAPABILITY = "mobile.relay-host-worktree-deltas.v1";
var MOBILE_RELAY_HOSTS_CHANGED_EVENT_RUNTIME_CAPABILITY = "mobile.relay-hosts-changed-event.v1";
var MOBILE_RELAY_HOST_ROWS_CHANGED_EVENT_RUNTIME_CAPABILITY = "mobile.relay-host-rows-changed-event.v1";
var MOBILE_RELAY_HOST_ROWS_SERVER_DELTA_RUNTIME_CAPABILITY = "mobile.relay-host-rows-server-delta.v1";
var MOBILE_RELAY_HOST_ROWS_TOO_LARGE_RUNTIME_CAPABILITY = "mobile.relay-host-rows-too-large.v1";
var MOBILE_RELAY_RUNTIME_CAPABILITIES = [
  DELEGATED_MOBILE_DEVICES_RUNTIME_CAPABILITY,
  DELEGATED_MOBILE_DEVICE_SYNC_ORIGIN_RUNTIME_CAPABILITY,
  DELEGATED_RUNTIME_DEVICES_RUNTIME_CAPABILITY,
  DELEGATED_PHONE_SERVER_OFFER_RUNTIME_CAPABILITY,
  MOBILE_DESKTOP_RELAY_RUNTIME_CAPABILITY,
  MOBILE_RELAY_HOST_WORKTREE_DELTAS_RUNTIME_CAPABILITY,
  MOBILE_RELAY_HOSTS_CHANGED_EVENT_RUNTIME_CAPABILITY,
  MOBILE_RELAY_HOST_ROWS_CHANGED_EVENT_RUNTIME_CAPABILITY,
  MOBILE_RELAY_HOST_ROWS_TOO_LARGE_RUNTIME_CAPABILITY,
  ...ORCA_SIDEBAR_INPUTS_IS_MAIN ? [] : [MOBILE_RELAY_HOST_ROWS_SERVER_DELTA_RUNTIME_CAPABILITY]
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/mobile-runtime-capabilities.ts
var NOTIFICATIONS_REMOTE_PUSH_RUNTIME_CAPABILITY = "notifications.remote-push.v1";
var NOTIFICATIONS_PUSH_COVERAGE_RUNTIME_CAPABILITY = "notifications.push-coverage.v1";
var MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY = "mobile.project-admission.v1";
var MOBILE_CLONE_CANCEL_RUNTIME_CAPABILITY = "mobile.clone-cancel.v1";
var MOBILE_RUNTIME_CAPABILITIES = [
  "mobile.tasks.v1",
  MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY,
  MOBILE_CLONE_CANCEL_RUNTIME_CAPABILITY,
  NOTIFICATIONS_REMOTE_PUSH_RUNTIME_CAPABILITY,
  NOTIFICATIONS_DESKTOP_PRESENCE_RUNTIME_CAPABILITY,
  NOTIFICATIONS_PUSH_COVERAGE_RUNTIME_CAPABILITY,
  PAIRED_DESKTOP_MOBILE_OFFER_RUNTIME_CAPABILITY,
  ...MOBILE_RELAY_RUNTIME_CAPABILITIES
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/orcad-runtime-capabilities.ts
var IDLE_HOLDING_BROWSER_STREAMS = new Set([
  "browser.screencast",
  "network.browserTunnel"
]);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/github/attachments/image-attachment.ts
var GITHUB_IMAGE_ATTACHMENT_CAPABILITY = "github.image-attachments.v1";
var GITHUB_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/jira/jira-agent-capability.ts
var JIRA_AGENT_ACCESS_RUNTIME_CAPABILITY = "jira.agent-access.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/jira/jira-attachment-image.ts
var JIRA_IMAGE_CAPABILITY = "jira.attachment-images.v1";
var JIRA_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
var JIRA_IMAGE_CHUNK_BYTES = 64 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/jira/jira-detail-capabilities.ts
var JIRA_ISSUE_SUMMARY_RUNTIME_CAPABILITY = "jira.issue-summary-generation.v1";
var JIRA_USER_FIELDS_RUNTIME_CAPABILITY = "jira.user-fields.v1";
var JIRA_TRANSITION_FIELDS_RUNTIME_CAPABILITY = "jira.transition-fields.v1";
var JIRA_CURRENT_SPRINT_RUNTIME_CAPABILITY = "jira.current-sprint.v1";
var JIRA_DETAIL_RUNTIME_CAPABILITIES = [
  JIRA_USER_FIELDS_RUNTIME_CAPABILITY,
  JIRA_IMAGE_CAPABILITY,
  JIRA_ISSUE_SUMMARY_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/jira/jira-quick-filters.ts
var JIRA_STATUS_FILTER_RUNTIME_CAPABILITY = "jira.issue-list-statuses.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/jira/jira-saved-filter-capability.ts
var JIRA_SAVED_FILTER_RUNTIME_CAPABILITY = "jira.saved-filter-state.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/work-items/task-source-runtime-capabilities.ts
var TASK_SOURCE_CONTEXT_RUNTIME_CAPABILITY = "task-source-context.v1";
var GITHUB_CANONICAL_DETAILS_RUNTIME_CAPABILITY = "github.canonical-details.v1";
var GITHUB_EXACT_DETAILS_READ_INTENT_RUNTIME_CAPABILITY = "github.exact-details-read-intent.v1";
var GITHUB_ACCOUNT_EXPECTATION_RUNTIME_CAPABILITY = "github.account-expectation.v1";
var LINEAR_ISSUE_ATTRIBUTE_FILTER_RUNTIME_CAPABILITY = "linear.issue-attribute-filter.v1";
var JIRA_MOBILE_CONNECT_RUNTIME_CAPABILITY = "jira.mobile-connect.v1";
var TASK_SOURCE_RUNTIME_CAPABILITIES = [
  TASK_SOURCE_CONTEXT_RUNTIME_CAPABILITY,
  GITHUB_CANONICAL_DETAILS_RUNTIME_CAPABILITY,
  GITHUB_EXACT_DETAILS_READ_INTENT_RUNTIME_CAPABILITY,
  GITHUB_ACCOUNT_EXPECTATION_RUNTIME_CAPABILITY,
  GITHUB_IMAGE_ATTACHMENT_CAPABILITY,
  LINEAR_ISSUE_ATTRIBUTE_FILTER_RUNTIME_CAPABILITY,
  JIRA_TRANSITION_FIELDS_RUNTIME_CAPABILITY,
  JIRA_AGENT_ACCESS_RUNTIME_CAPABILITY,
  JIRA_CURRENT_SPRINT_RUNTIME_CAPABILITY,
  ...JIRA_DETAIL_RUNTIME_CAPABILITIES,
  JIRA_SAVED_FILTER_RUNTIME_CAPABILITY,
  JIRA_STATUS_FILTER_RUNTIME_CAPABILITY,
  JIRA_MOBILE_CONNECT_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/runtime-policy/terminal-limit-policy.ts
var TERMINAL_LIMIT_RUNTIME_CAPABILITY = "terminal.limit-policy.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/concurrency/event-loop-yield.ts
var pendingRendererYields = new Map;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/text/utf8-byte-limits.ts
var MAX_UTF8_SCRATCH_BYTES = 1024 * 1024;
var utf8Encoder = new TextEncoder;
var utf8Scratch = new Uint8Array(0);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/clipboard/clipboard-text.ts
var CLIPBOARD_TEXT_READ_MAX_BYTES = 16 * 1024 * 1024;
var CLIPBOARD_TEXT_WRITE_MAX_BYTES = 16 * 1024 * 1024;
var CLIPBOARD_TEXT_MEASURE_YIELD_CODE_UNITS = 256 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/input/terminal-input.ts
var TERMINAL_INPUT_CHUNK_MAX_BYTES = 16 * 1024;
var TERMINAL_INPUT_MAX_BYTES = 16 * 1024 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/input/terminal-ordered-input.ts
var TERMINAL_ORDERED_INPUT_CAPABILITY = "terminal.ordered-input.v1";
var TERMINAL_ORDERED_INPUT_MAX_BYTES = TERMINAL_INPUT_MAX_BYTES + 1024 * 1024;
var TERMINAL_ORDERED_INPUT_HOST_MAX_BYTES = 64 * 1024 * 1024;

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/program-status/protocol.ts
var PROGRAM_STATUS_OSC_PREFIX = "\x1B]7501;";
var PROGRAM_STATUS_RUNTIME_CAPABILITY = "terminal.program-status.v1";
var PROGRAM_STATUS_STATES = ["idle", "working", "done", "blocked", "error"];
var PROGRAM_STATUS_KINDS = ["permission", "question", "auth"];
var PROGRAM_STATUS_QUERY_REPLY = `${PROGRAM_STATUS_OSC_PREFIX}?:states=${PROGRAM_STATUS_STATES.join(",")}:kinds=${PROGRAM_STATUS_KINDS.join(",")}\x1B\\`;
var utf8Decoder = new TextDecoder("utf-8", { fatal: true });

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/terminal/runtime-policy/terminal-runtime-capabilities.ts
var TERMINAL_QUERY_REPLY_INPUT_RUNTIME_CAPABILITY = "terminal.query-reply-input.v1";
var TERMINAL_PROMPT_DELIVERY_RUNTIME_CAPABILITY = "terminal.prompt-delivery.v1";
var TERMINAL_PAIRED_PARKING_RUNTIME_CAPABILITY = "terminal.paired-parking.v1";
var AGENT_STATUS_TURN_END_RUNTIME_CAPABILITY = "agent-status.turn-ended-at.v1";
var TERMINAL_SPAWN_INTENT_RUNTIME_CAPABILITY = "terminal.spawn-intent.v1";
var TERMINAL_CREATE_IDEMPOTENCY_RUNTIME_CAPABILITY = "terminal.create-idempotency.v2";
var TERMINAL_CREATE_SHELL_SELECTION_RUNTIME_CAPABILITY = "terminal.create-shell-selection.v1";
var TERMINAL_SPLIT_RETRY_RUNTIME_CAPABILITY = "terminal.split-retry.v1";
var TERMINAL_SEND_APPROVAL_GUARD_RUNTIME_CAPABILITY = "terminal.send-approval-guard.v1";
var TERMINAL_RUNTIME_CAPABILITIES = [
  TERMINAL_ORDERED_INPUT_CAPABILITY,
  TERMINAL_LIMIT_RUNTIME_CAPABILITY,
  "terminal.binary-stream.v1",
  PROGRAM_STATUS_RUNTIME_CAPABILITY,
  "terminal.multiplex.v1",
  TERMINAL_QUERY_REPLY_INPUT_RUNTIME_CAPABILITY,
  TERMINAL_PROMPT_DELIVERY_RUNTIME_CAPABILITY,
  TERMINAL_PAIRED_PARKING_RUNTIME_CAPABILITY,
  AGENT_STATUS_TURN_END_RUNTIME_CAPABILITY,
  TERMINAL_SPAWN_INTENT_RUNTIME_CAPABILITY,
  ...TERMINAL_QUICK_COMMAND_RUNTIME_CAPABILITIES,
  TERMINAL_CREATE_IDEMPOTENCY_RUNTIME_CAPABILITY,
  TERMINAL_CREATE_SHELL_SELECTION_RUNTIME_CAPABILITY,
  TERMINAL_SPLIT_RETRY_RUNTIME_CAPABILITY,
  TERMINAL_SEND_APPROVAL_GUARD_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/protocol/protocol-version.ts
var NATIVE_REMOTE_RUNTIME_CLIENT_CAPABILITIES = [
  SESSION_TAB_CLOSE_INTENT_RUNTIME_CAPABILITY,
  AGENT_SESSION_BOUNDARY_RUNTIME_CAPABILITY,
  WORKTREE_VISIBILITY_DEFAULTS_RUNTIME_CAPABILITY,
  WORKTREE_VISIBILITY_SOURCE_DEFAULTS_RUNTIME_CAPABILITY,
  WORKTREE_GITHUB_PR_SUPPRESSION_RUNTIME_CAPABILITY,
  REPO_SEARCH_QUALIFIED_REFS_RUNTIME_CAPABILITY,
  REPO_SEARCH_CANONICAL_REFS_RUNTIME_CAPABILITY,
  ...AUTOMATION_RUNTIME_CLIENT_CAPABILITIES,
  AGENT_LAUNCH_RUNTIME_CAPABILITY
];

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/worktree/metadata/workspace-unread-raise-capability.ts
var WORKSPACE_UNREAD_HOST_RAISES_CAPABILITY = "workspace-unread.host-raises.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/google/google-connect-types.ts
var GOOGLE_TRIGGERS_RUNTIME_CAPABILITY = "google.triggers.v1";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/paired-e2ee-compressed-frame.ts
var COMPRESSED_FRAMES_CLIENT_CAPABILITY = "transport.compressed-frames.v1";
function compressedFramesDisabled() {
  return typeof process !== "undefined" && process.env?.ORCA_DISABLE_MOBILE_COMPRESSED_FRAMES === "1";
}
var COMPRESSED_FRAME_KIND = 122;
var COMPRESSED_FRAME_HEADER_BYTES = 6;
var PAYLOAD_KIND_BYTES = { text: 1, binary: 2 };
function readCompressedFrame(frame) {
  if (frame.byteLength < COMPRESSED_FRAME_HEADER_BYTES || frame[0] !== COMPRESSED_FRAME_KIND) {
    return null;
  }
  const payloadKind = frame[1] === PAYLOAD_KIND_BYTES.text ? "text" : frame[1] === PAYLOAD_KIND_BYTES.binary ? "binary" : null;
  if (!payloadKind) {
    return null;
  }
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  return {
    payloadKind,
    inflatedByteLength: view.getUint32(2, true),
    gzipped: frame.subarray(COMPRESSED_FRAME_HEADER_BYTES)
  };
}
function inflateCompressedFrame(frame, codec) {
  const compressed = readCompressedFrame(frame);
  if (!compressed) {
    return null;
  }
  const { payloadKind, inflatedByteLength, gzipped } = compressed;
  const maxBytes = payloadKind === "text" ? REMOTE_RUNTIME_MAX_OUTBOUND_JSON_BYTES : REMOTE_RUNTIME_MAX_OUTBOUND_BINARY_FRAME_BYTES;
  if (inflatedByteLength > maxBytes) {
    throw new Error(`Compressed frame claims ${inflatedByteLength} bytes`);
  }
  const bytes = codec.gunzip(gzipped, inflatedByteLength + 1);
  if (bytes.byteLength !== inflatedByteLength) {
    throw new Error("Compressed frame inflated to an unexpected length");
  }
  return payloadKind === "binary" ? { kind: "binary", bytes } : { kind: "text", text: codec.decodeUtf8(bytes) };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-client-capabilities.ts
function remoteRuntimeClientCapabilities(additionalCapabilities = []) {
  return Array.from(new Set([
    AGENT_SESSION_BACKGROUND_TASK_STOP_CAPABILITY,
    AGENT_SESSION_BACKGROUND_TASK_ROW_STOP_CAPABILITY,
    GOOGLE_TRIGGERS_RUNTIME_CAPABILITY,
    AGENT_SESSION_BACKGROUND_TASK_CHILD_VIEWS_CAPABILITY,
    AGENT_SESSION_TURN_ITEM_CAPABILITY,
    SESSION_TAB_CLOSE_INTENT_RUNTIME_CAPABILITY,
    SESSION_TABS_AUTHORITATIVE_INVENTORY_RUNTIME_CAPABILITY,
    AGENT_SESSION_BOUNDARY_RUNTIME_CAPABILITY,
    SKILL_INSTALL_RESULT_V2_CAPABILITY,
    WORKTREE_GITHUB_PR_SUPPRESSION_RUNTIME_CAPABILITY,
    WORKTREE_VISIBILITY_DEFAULTS_RUNTIME_CAPABILITY,
    WORKTREE_VISIBILITY_SOURCE_DEFAULTS_RUNTIME_CAPABILITY,
    AUTOMATION_OWNER_FENCING_RUNTIME_CAPABILITY,
    REPO_SEARCH_QUALIFIED_REFS_RUNTIME_CAPABILITY,
    REPO_SEARCH_CANONICAL_REFS_RUNTIME_CAPABILITY,
    TERMINAL_QUICK_COMMAND_LONG_PROMPTS_RUNTIME_CAPABILITY,
    TERMINAL_QUICK_COMMAND_LARGE_LISTS_RUNTIME_CAPABILITY,
    BOTS_ITEM_WAITING_CAPABILITY,
    BOTS_PERSISTENT_NEEDS_YOU_CAPABILITY,
    ITEM_WAIT_ENDED_CAPABILITY,
    BOTS_ITEM_REASSIGN_CAPABILITY,
    ...ORCA_SIDEBAR_INPUTS_IS_MAIN ? [WORKSPACE_UNREAD_HOST_RAISES_CAPABILITY] : [],
    ...compressedFramesDisabled() ? [] : [COMPRESSED_FRAMES_CLIENT_CAPABILITY],
    ...additionalCapabilities
  ]));
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-client-handshake.ts
function formatRemoteRuntimeCloseMessage(code, reason) {
  const suffixParts = [];
  if (code !== 1005 && code !== 1006) {
    suffixParts.push(String(code));
  }
  const reasonText = reason.toString().trim();
  if (reasonText) {
    suffixParts.push(reasonText);
  }
  return suffixParts.length > 0 ? `Remote Orca runtime closed the connection (${suffixParts.join(": ")}).` : "Remote Orca runtime closed the connection.";
}
function ignoreSettledRemoteRuntimeSocketError() {}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/pairing/device-key-proof.ts
import nacl from "tweetnacl";
var DOMAIN = "orca-device-proof/v1";
var TRANSCRIPT_HASH_BYTES = 32;
function encodeDeviceProofMessage(purpose, transcriptHash) {
  if (transcriptHash.length !== TRANSCRIPT_HASH_BYTES) {
    throw new Error("device proof needs a 32-byte transcript hash");
  }
  const prefix = new TextEncoder().encode(`${DOMAIN}\x00${purpose}\x00`);
  const message = new Uint8Array(prefix.length + transcriptHash.length);
  message.set(prefix);
  message.set(transcriptHash, prefix.length);
  return message;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-contract.ts
var MOBILE_E2EE_V2_PROTOCOL = "orca-mobile-e2ee";
var MOBILE_E2EE_V2_TRANSCRIPT_DOMAIN = "orca-mobile-e2ee/v2/transcript";
var BASE64URL_16_PATTERN2 = /^[A-Za-z0-9_-]{16}$/;
function validateMobileE2EEV2Handshake(helloValue, readyValue) {
  if (!isExactRecord(helloValue, [
    "type",
    "v",
    "clientPublicKeyB64",
    "clientNonceB64",
    "capabilities",
    "context"
  ]) || !isExactRecord(readyValue, [
    "type",
    "v",
    "desktopPublicKeyB64",
    "clientNonceB64",
    "desktopNonceB64",
    "selection",
    "context"
  ]) || helloValue.type !== "e2ee_hello" || helloValue.v !== 2 || readyValue.type !== "e2ee_ready" || readyValue.v !== 2 || !hasExactCapabilities(helloValue.capabilities) || !hasMatchingSelection(helloValue.capabilities, readyValue.selection) || readyValue.clientNonceB64 !== helloValue.clientNonceB64) {
    return null;
  }
  const helloContext = parseContext(helloValue.context);
  const readyContext = parseContext(readyValue.context);
  if (!helloContext || !readyContext || !contextsEqual(helloContext, readyContext)) {
    return null;
  }
  const clientPublicKey = decodeCanonicalBase64Bytes(helloValue.clientPublicKeyB64, 32);
  const desktopPublicKey = decodeCanonicalBase64Bytes(readyValue.desktopPublicKeyB64, 32);
  const clientNonce = decodeCanonicalBase64Bytes(helloValue.clientNonceB64, 32);
  const desktopNonce = decodeCanonicalBase64Bytes(readyValue.desktopNonceB64, 32);
  if (!clientPublicKey || !desktopPublicKey || !clientNonce || !desktopNonce) {
    return null;
  }
  return {
    hello: helloValue,
    ready: readyValue,
    clientPublicKey,
    desktopPublicKey,
    clientNonce,
    desktopNonce
  };
}
function encodeMobileE2EEV2Transcript(handshake) {
  const { hello, ready } = handshake;
  const contextFields = (prefix, ctx) => [
    [`${prefix}.context.protocol`, utf8(ctx.protocol)],
    [`${prefix}.context.initiator`, utf8(ctx.initiator)],
    [`${prefix}.context.responder`, utf8(ctx.responder)],
    [`${prefix}.context.transport`, utf8(ctx.transport)],
    [`${prefix}.context.relay-host-id`, utf8(ctx.relayHostId ?? "")]
  ];
  const fields = [
    ["domain", utf8(MOBILE_E2EE_V2_TRANSCRIPT_DOMAIN)],
    ["mobile-to-desktop.type", utf8(hello.type)],
    ["mobile-to-desktop.version", uint32(hello.v)],
    ["mobile-to-desktop.client-public-key", handshake.clientPublicKey],
    ["mobile-to-desktop.client-nonce", handshake.clientNonce],
    ["mobile-to-desktop.capabilities.framing", encodeNumberList(hello.capabilities.framing)],
    [
      "mobile-to-desktop.capabilities.payload-kinds",
      encodeStringList(hello.capabilities.payloadKinds)
    ]
  ];
  if (hello.capabilities.ciphers) {
    fields.push([
      "mobile-to-desktop.capabilities.ciphers",
      encodeStringList(hello.capabilities.ciphers)
    ]);
  }
  fields.push(...contextFields("mobile-to-desktop", hello.context), ["desktop-to-mobile.type", utf8(ready.type)], ["desktop-to-mobile.version", uint32(ready.v)], ["desktop-to-mobile.desktop-public-key", handshake.desktopPublicKey], ["desktop-to-mobile.client-nonce-echo", handshake.clientNonce], ["desktop-to-mobile.desktop-nonce", handshake.desktopNonce], ["desktop-to-mobile.selection.framing", uint32(ready.selection.framing)], ["desktop-to-mobile.selection.payload-kinds", encodeStringList(ready.selection.payloadKinds)]);
  if (ready.selection.cipher) {
    fields.push(["desktop-to-mobile.selection.cipher", utf8(ready.selection.cipher)]);
  }
  fields.push(...contextFields("desktop-to-mobile", ready.context));
  return concatBytes(fields.map(([name, value]) => concatBytes([uint32(utf8(name).length), utf8(name), uint32(value.length), value])));
}
function parseContext(value) {
  if (!isRecord(value)) {
    return null;
  }
  const transport = value.transport;
  const keys = transport === "relay" ? ["protocol", "initiator", "responder", "transport", "relayHostId"] : ["protocol", "initiator", "responder", "transport"];
  if (!isExactRecord(value, keys)) {
    return null;
  }
  if (value.protocol !== MOBILE_E2EE_V2_PROTOCOL || value.initiator !== "mobile" || value.responder !== "desktop" || transport !== "direct" && transport !== "relay") {
    return null;
  }
  if (transport === "relay" && (typeof value.relayHostId !== "string" || !BASE64URL_16_PATTERN2.test(value.relayHostId))) {
    return null;
  }
  return value;
}
function isValidCipher(value) {
  return value === "xsalsa20-poly1305" || value === "aes-256-gcm";
}
function hasValidCiphers(value) {
  return Array.isArray(value) && value.length > 0 && value.length <= 2 && value.every(isValidCipher) && new Set(value).size === value.length;
}
function isTextBinaryPayloadKinds(value) {
  return Array.isArray(value) && value.length === 2 && value[0] === "text" && value[1] === "binary";
}
function hasExactCapabilities(value) {
  if (!isRecord(value)) {
    return false;
  }
  const hasCiphers = "ciphers" in value;
  return isExactRecord(value, hasCiphers ? ["framing", "payloadKinds", "ciphers"] : ["framing", "payloadKinds"]) && Array.isArray(value.framing) && value.framing.length === 1 && value.framing[0] === 2 && isTextBinaryPayloadKinds(value.payloadKinds) && (!hasCiphers || hasValidCiphers(value.ciphers));
}
function hasMatchingSelection(capabilities, value) {
  const hasCiphers = capabilities.ciphers !== undefined;
  return isExactRecord(value, hasCiphers ? ["framing", "payloadKinds", "cipher"] : ["framing", "payloadKinds"]) && value.framing === 2 && isTextBinaryPayloadKinds(value.payloadKinds) && (!hasCiphers || isValidCipher(value.cipher) && capabilities.ciphers.includes(value.cipher));
}
function contextsEqual(left, right) {
  return left.protocol === right.protocol && left.initiator === right.initiator && left.responder === right.responder && left.transport === right.transport && left.relayHostId === right.relayHostId;
}
function decodeCanonicalBase64Bytes(value, length) {
  if (typeof value !== "string" || value.length !== Math.ceil(length / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return null;
  }
  try {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return bytes.length === length && encodeBase64(bytes) === value ? bytes : null;
  } catch {
    return null;
  }
}
function encodeBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}
function encodeNumberList(values) {
  return concatBytes([uint32(values.length), ...values.map(uint32)]);
}
function encodeStringList(values) {
  return concatBytes([
    uint32(values.length),
    ...values.map((value) => {
      const bytes = utf8(value);
      return concatBytes([uint32(bytes.length), bytes]);
    })
  ]);
}
function uint32(value) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
}
var TEXT_ENCODER = new TextEncoder;
var utf8 = (value) => TEXT_ENCODER.encode(value);
function concatBytes(parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
var isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
function isExactRecord(value, keys) {
  if (!isRecord(value)) {
    return false;
  }
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/mobile-e2ee-v2-framing.ts
import nacl2 from "tweetnacl";
var NONCE_LENGTH = 24;
var AES_GCM_IV_LENGTH = 12;
var AES_GCM_TAG_LENGTH = 16;
var SESSION_ID_LENGTH = 32;
var HEADER_LENGTH = SESSION_ID_LENGTH + 1 + 1 + 8;
var FRAME_VERSION = 2;
var MAX_COUNTER = (1n << 64n) - 1n;
function sealMobileE2EEV2Frame(args) {
  validateFrameInputs(args.key, args.sessionId, args.counter);
  if (args.cipher === "aes-256-gcm") {
    if (!args.sealAes256Gcm) {
      throw new Error("AES-256-GCM seal primitive is unavailable");
    }
    const iv = encodeAesGcmIv(args);
    const aad = encodeHeader(args);
    return args.sealAes256Gcm(args.payload, iv, args.key, aad);
  }
  const nonce = encodeNonce(args);
  const plaintext = new Uint8Array(HEADER_LENGTH + args.payload.length);
  writeHeader(plaintext, args);
  plaintext.set(args.payload, HEADER_LENGTH);
  const ciphertext = (args.sealSecretbox ?? nacl2.secretbox)(plaintext, nonce, args.key);
  const out = new Uint8Array(NONCE_LENGTH + ciphertext.length);
  out.set(nonce, 0);
  out.set(ciphertext, NONCE_LENGTH);
  return out;
}
function openMobileE2EEV2Frame(args) {
  validateFrameInputs(args.key, args.sessionId, args.expectedCounter);
  const expected = {
    sessionId: args.sessionId,
    direction: args.direction,
    payloadKind: args.payloadKind,
    counter: args.expectedCounter
  };
  if (args.cipher === "aes-256-gcm") {
    if (!args.openAes256Gcm || args.frame.length < AES_GCM_IV_LENGTH + AES_GCM_TAG_LENGTH) {
      return null;
    }
    const iv = encodeAesGcmIv(expected);
    if (!equalBytes(args.frame.subarray(0, AES_GCM_IV_LENGTH), iv)) {
      return null;
    }
    return args.openAes256Gcm(args.frame, iv, args.key, encodeHeader(expected));
  }
  if (args.frame.length < NONCE_LENGTH + nacl2.secretbox.overheadLength + HEADER_LENGTH) {
    return null;
  }
  const nonce = encodeNonce(expected);
  if (!equalBytes(args.frame.subarray(0, NONCE_LENGTH), nonce)) {
    return null;
  }
  const openSecretbox = args.openSecretbox ?? nacl2.secretbox.open;
  const plaintext = openSecretbox(args.frame.subarray(NONCE_LENGTH), nonce, args.key);
  if (!plaintext) {
    return null;
  }
  const header = encodeHeader(expected);
  if (!equalBytes(plaintext.subarray(0, HEADER_LENGTH), header)) {
    return null;
  }
  return plaintext.subarray(HEADER_LENGTH);
}
function writeHeader(target, args) {
  target.set(args.sessionId, 0);
  target[SESSION_ID_LENGTH] = directionByte(args.direction);
  target[SESSION_ID_LENGTH + 1] = payloadKindByte(args.payloadKind);
  writeUint64(target, SESSION_ID_LENGTH + 2, args.counter);
}
function encodeHeader(args) {
  const header = new Uint8Array(HEADER_LENGTH);
  writeHeader(header, args);
  return header;
}
function encodeNonce(args) {
  const nonce = new Uint8Array(NONCE_LENGTH);
  nonce.set(args.sessionId.subarray(0, 12), 0);
  nonce[12] = FRAME_VERSION;
  nonce[13] = directionByte(args.direction);
  nonce[14] = payloadKindByte(args.payloadKind);
  nonce[15] = 0;
  writeUint64(nonce, 16, args.counter);
  return nonce;
}
function encodeAesGcmIv(args) {
  const iv = new Uint8Array(AES_GCM_IV_LENGTH);
  iv[0] = args.sessionId[0];
  iv[1] = args.sessionId[1];
  iv[2] = FRAME_VERSION;
  iv[3] = directionByte(args.direction) << 1 | payloadKindByte(args.payloadKind);
  writeUint64(iv, 4, args.counter);
  return iv;
}
function directionByte(direction) {
  return direction === "mobile-to-desktop" ? 0 : 1;
}
function payloadKindByte(kind) {
  return kind === "text" ? 0 : 1;
}
function validateFrameInputs(key, sessionId, counter) {
  if (key.length !== nacl2.secretbox.keyLength) {
    throw new Error(`Invalid E2EE v2 key length: ${key.length}`);
  }
  if (sessionId.length !== SESSION_ID_LENGTH) {
    throw new Error(`Invalid E2EE v2 session ID length: ${sessionId.length}`);
  }
  if (counter < 0n || counter > MAX_COUNTER) {
    throw new Error(`Invalid E2EE v2 counter: ${counter}`);
  }
}
function writeUint64(target, offset, value) {
  let remaining = value;
  for (let index = 7;index >= 0; index--) {
    target[offset + index] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
}
function equalBytes(left, right) {
  if (left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0;index < left.length; index++) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/paired-e2ee-v2-client-session.ts
var TEXT_ENCODER2 = new TextEncoder;
var TEXT_DECODER = new TextDecoder;

class PairedE2EEV2ClientSession {
  primitives;
  clientSecretKey;
  pinnedDesktopPublicKey;
  hello;
  inboundCounter = 0n;
  outboundCounter = 0n;
  schedule = null;
  precomputedSharedSecret = null;
  cipher = "xsalsa20-poly1305";
  transcriptHashB64Value = null;
  constructor(primitives, clientSecretKey, pinnedDesktopPublicKey, hello) {
    this.primitives = primitives;
    this.clientSecretKey = clientSecretKey;
    this.pinnedDesktopPublicKey = pinnedDesktopPublicKey;
    this.hello = hello;
  }
  static create(args) {
    const { primitives } = args;
    const keyPair = args.clientKeyPair ?? primitives.generateKeyPair();
    const clientNonce = args.clientNonce ?? primitives.randomBytes(32);
    if (clientNonce.length !== 32) {
      throw new Error(`Invalid client nonce length: ${clientNonce.length}`);
    }
    const offeredCiphers = args.ciphers && args.ciphers.length > 0 ? args.ciphers.filter((cipher) => cipher !== "aes-256-gcm" || primitives.sealAes256Gcm !== undefined && primitives.openAes256Gcm !== undefined) : undefined;
    return new PairedE2EEV2ClientSession(primitives, keyPair.secretKey, primitives.publicKeyFromBase64(args.desktopPublicKeyB64), {
      type: "e2ee_hello",
      v: 2,
      clientPublicKeyB64: primitives.publicKeyToBase64(keyPair.publicKey),
      clientNonceB64: primitives.encodeBase64(clientNonce),
      capabilities: {
        framing: [2],
        payloadKinds: ["text", "binary"],
        ...offeredCiphers && offeredCiphers.length > 0 ? { ciphers: offeredCiphers } : {}
      },
      context: {
        protocol: "orca-mobile-e2ee",
        initiator: "mobile",
        responder: "desktop",
        transport: args.transport,
        ...args.relayHostId ? { relayHostId: args.relayHostId } : {}
      }
    });
  }
  precomputeSharedSecret() {
    this.precomputedSharedSecret ??= this.primitives.deriveSharedKey(this.clientSecretKey, this.pinnedDesktopPublicKey);
  }
  acceptReady(ready) {
    const handshake = validateMobileE2EEV2Handshake(this.hello, ready);
    if (!handshake || !equalBytes2(handshake.desktopPublicKey, this.pinnedDesktopPublicKey)) {
      return false;
    }
    const selectedCipher = handshake.ready.selection.cipher ?? "xsalsa20-poly1305";
    if (selectedCipher === "aes-256-gcm" && (!this.primitives.sealAes256Gcm || !this.primitives.openAes256Gcm)) {
      return false;
    }
    this.cipher = selectedCipher;
    const sharedSecret = this.precomputedSharedSecret ?? this.primitives.deriveSharedKey(this.clientSecretKey, this.pinnedDesktopPublicKey);
    this.precomputedSharedSecret = null;
    this.schedule = this.primitives.deriveV2KeySchedule({
      sharedSecret,
      transcript: encodeMobileE2EEV2Transcript(handshake),
      clientNonce: handshake.clientNonce,
      desktopNonce: handshake.desktopNonce
    });
    this.transcriptHashB64Value = this.primitives.encodeBase64(this.schedule.transcriptHash);
    return true;
  }
  get isReady() {
    return this.transcriptHashB64Value !== null;
  }
  get transcriptHashB64() {
    if (!this.transcriptHashB64Value) {
      throw new Error("E2EE v2 ready has not been accepted");
    }
    return this.transcriptHashB64Value;
  }
  openText(frameB64) {
    const frame = this.decodeCanonicalBase64(frameB64);
    if (!frame) {
      return null;
    }
    const plaintext = this.open(frame, "text");
    if (!plaintext) {
      return null;
    }
    return this.primitives.decodeUtf8 ? this.primitives.decodeUtf8(plaintext) : TEXT_DECODER.decode(plaintext);
  }
  openBinary(frame) {
    return this.open(frame, "binary");
  }
  sealText(plaintext) {
    return this.primitives.encodeBase64(this.seal(TEXT_ENCODER2.encode(plaintext), "text"));
  }
  sealBinary(plaintext) {
    return this.seal(plaintext, "binary");
  }
  open(frame, payloadKind) {
    if (!this.schedule) {
      return null;
    }
    const plaintext = openMobileE2EEV2Frame({
      frame,
      key: this.schedule.desktopToMobileKey,
      sessionId: this.schedule.sessionId,
      direction: "desktop-to-mobile",
      payloadKind,
      expectedCounter: this.inboundCounter,
      cipher: this.cipher,
      openSecretbox: this.primitives.openSecretbox,
      openAes256Gcm: this.primitives.openAes256Gcm
    });
    if (plaintext) {
      this.inboundCounter++;
    }
    return plaintext;
  }
  seal(plaintext, payloadKind) {
    if (!this.schedule) {
      throw new Error("E2EE v2 ready has not been accepted");
    }
    const frame = sealMobileE2EEV2Frame({
      payload: plaintext,
      key: this.schedule.mobileToDesktopKey,
      sessionId: this.schedule.sessionId,
      direction: "mobile-to-desktop",
      payloadKind,
      counter: this.outboundCounter,
      cipher: this.cipher,
      sealSecretbox: this.primitives.sealSecretbox,
      sealAes256Gcm: this.primitives.sealAes256Gcm
    });
    this.outboundCounter++;
    return frame;
  }
  decodeCanonicalBase64(value) {
    if (this.primitives.decodeCanonicalBase64) {
      return this.primitives.decodeCanonicalBase64(value);
    }
    try {
      const bytes = this.primitives.decodeBase64(value);
      return this.primitives.encodeBase64(bytes) === value ? bytes : null;
    } catch {
      return null;
    }
  }
}
function equalBytes2(left, right) {
  if (left.length !== right.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0;index < left.length; index++) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/paired-e2ee-client-handshake.ts
class PairedE2EEDowngradeError extends Error {
  constructor(stage) {
    super(`host is latched to E2EE v2; refusing legacy ${stage}`);
  }
}
function createPairedE2EEClientHandshake(args) {
  return args.framing === "v2" ? createV2Handshake(args) : createLegacyHandshake(args);
}
function createLegacyHandshake(args) {
  const { primitives } = args;
  const parseJson = args.parseJson ?? JSON.parse;
  const serializeJson = args.serializeJson ?? JSON.stringify;
  const mayUseLegacy = () => args.legacyGate?.mayUseLegacy() ?? true;
  const keyPair = args.clientKeyPair ?? primitives.generateKeyPair();
  const channel = createPairedE2EELegacyChannel(primitives, primitives.deriveSharedKey(keyPair.secretKey, primitives.publicKeyFromBase64(args.hostPublicKeyB64)));
  return {
    framing: "legacy",
    channel,
    helloText: () => {
      if (!mayUseLegacy()) {
        throw new PairedE2EEDowngradeError("hello");
      }
      return JSON.stringify({
        type: "e2ee_hello",
        publicKeyB64: primitives.publicKeyToBase64(keyPair.publicKey)
      });
    },
    acceptReadyText: (frame) => {
      const ready = parseJsonOrUndefined(frame, parseJson);
      if (ready === undefined) {
        return "invalid";
      }
      if (readStringField(ready, "type") !== "e2ee_ready") {
        return "unexpected";
      }
      return mayUseLegacy() ? "accepted" : "downgrade_refused";
    },
    transcriptHashB64: () => null,
    sealAuth: async (credential, options) => {
      if (credential.kind !== "token" || credential.teammateView) {
        throw new Error("device-key credentials need E2EE v2");
      }
      if (!mayUseLegacy()) {
        throw new PairedE2EEDowngradeError("auth");
      }
      return channel.sealText(serializeJson({
        type: "e2ee_auth",
        deviceToken: credential.deviceToken,
        ...options?.clientCapabilities ? { clientCapabilities: options.clientCapabilities } : {}
      }));
    },
    classifyAuthReply: (plaintext) => {
      const reply = parseJsonOrUndefined(plaintext, parseJson);
      if (reply === undefined) {
        return { kind: "invalid" };
      }
      const type = readStringField(reply, "type");
      return type === "e2ee_authenticated" ? { kind: "authenticated" } : rejectedReply(reply);
    }
  };
}
function createPairedE2EELegacyChannel(primitives, sharedKey) {
  return {
    sealText: (plaintext) => primitives.sealLegacyText(plaintext, sharedKey),
    openText: (frame) => primitives.openLegacyText(frame, sharedKey),
    sealBinary: (plaintext) => primitives.sealLegacyBinary(plaintext, sharedKey),
    openBinary: (frame) => primitives.openLegacyBinary(frame, sharedKey)
  };
}
function createV2Handshake(args) {
  const parseJson = args.parseJson ?? JSON.parse;
  const serializeJson = args.serializeJson ?? JSON.stringify;
  if (!args.transport) {
    throw new Error("E2EE v2 handshake requires a transport context");
  }
  const session = PairedE2EEV2ClientSession.create({
    primitives: args.primitives,
    desktopPublicKeyB64: args.hostPublicKeyB64,
    transport: args.transport,
    relayHostId: args.relayHostId,
    ciphers: args.ciphers,
    clientKeyPair: args.clientKeyPair,
    clientNonce: args.clientNonce
  });
  const sealTokenAuth = (credential, options) => {
    const transcriptHashB64 = session.transcriptHashB64;
    const capabilities = args.v2TokenCapabilities ? options?.clientCapabilities : undefined;
    return session.sealText(serializeJson({
      ...pairedE2EEV2TokenAuth(transcriptHashB64, credential.deviceToken),
      ...capabilities && { clientCapabilities: capabilities },
      ...credential.teammateView && { teammateView: credential.teammateView }
    }));
  };
  const sealDeviceKeyAuth = (credential, deviceProofB64, options) => session.sealText(serializeJson({
    ...pairedE2EEV2DeviceKeyAuth(session.transcriptHashB64, credential.deviceId, deviceProofB64),
    ...options?.clientCapabilities && { clientCapabilities: options.clientCapabilities },
    ...credential.teammateView && { teammateView: credential.teammateView }
  }));
  const sealSyncAuth = (credential, options) => credential.kind === "token" ? sealTokenAuth(credential, options) : ("signProof" in credential) ? sealDeviceKeyAuth(credential, credential.signProof(session.transcriptHashB64), options) : null;
  return {
    framing: "v2",
    channel: session,
    helloText: () => JSON.stringify(session.hello),
    precomputeSharedSecret: () => session.precomputeSharedSecret(),
    acceptReadyText: (frame) => {
      const ready = parseJsonOrUndefined(frame, parseJson);
      return ready === undefined ? "invalid" : session.acceptReady(ready) ? "accepted" : "unexpected";
    },
    transcriptHashB64: () => session.isReady ? session.transcriptHashB64 : null,
    sealAuthSync: sealSyncAuth,
    sealAuth: async (credential, options) => {
      const syncFrame = sealSyncAuth(credential, options);
      if (syncFrame !== null) {
        return syncFrame;
      }
      if (credential.kind !== "device-key" || !("sign" in credential)) {
        throw new Error("Unsupported E2EE v2 credential");
      }
      const sig = await credential.sign(encodeDeviceProofMessage("auth", args.primitives.decodeBase64(session.transcriptHashB64)));
      return sealDeviceKeyAuth(credential, args.primitives.encodeBase64(sig), options);
    },
    classifyAuthReply: (plaintext) => {
      const reply = parseJsonOrUndefined(plaintext, parseJson);
      return reply === undefined ? { kind: "invalid" } : classifyPairedE2EEV2AuthReply(reply, session.transcriptHashB64);
    }
  };
}
function pairedE2EEV2TokenAuth(transcriptHashB64, deviceToken) {
  return { type: "e2ee_auth", v: 2, transcriptHashB64, deviceToken };
}
function pairedE2EEV2DeviceKeyAuth(transcriptHashB64, deviceId, deviceProofB64) {
  return { type: "e2ee_auth", v: 2, transcriptHashB64, deviceId, deviceProofB64 };
}
function classifyPairedE2EEV2AuthReply(reply, transcriptHashB64) {
  const authenticated = isRecord2(reply) && Object.keys(reply).sort().join(",") === "transcriptHashB64,type,v" && reply.type === "e2ee_authenticated" && reply.v === 2 && reply.transcriptHashB64 === transcriptHashB64;
  return authenticated ? { kind: "authenticated" } : rejectedReply(reply);
}
function parseJsonOrUndefined(text, parseJson) {
  try {
    return parseJson(text);
  } catch {
    return;
  }
}
function isRecord2(value) {
  return typeof value === "object" && value !== null;
}
function readStringField(value, field) {
  return isRecord2(value) && typeof value[field] === "string" ? value[field] : null;
}
function rejectedReply(reply) {
  const error = isRecord2(reply) ? reply.error : undefined;
  const errorDeviceId = readStringField(error, "deviceId");
  return {
    kind: "rejected",
    type: readStringField(reply, "type"),
    errorCode: readStringField(error, "code"),
    ...errorDeviceId ? { errorDeviceId } : {}
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/paired-e2ee-framing-policy.ts
function createPairedE2EEFramingPolicy(hostPublicKeyB64, store) {
  store.hydrate();
  let helloRefused = false;
  const mayUseLegacy = () => store.isLatched(hostPublicKeyB64) === false;
  return {
    framingForNextDial: () => helloRefused && mayUseLegacy() ? "legacy" : "v2",
    mayUseLegacy,
    helloRefusalIsAuthFailure: () => store.isLatched(hostPublicKeyB64) === true,
    noteV2Authenticated: () => {
      helloRefused = false;
      store.latch(hostPublicKeyB64);
    },
    noteV2HelloRefused: () => {
      helloRefused = true;
      store.hydrate();
    }
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/paired-e2ee-node-primitives.ts
import { createCipheriv, createDecipheriv } from "node:crypto";
import nacl4 from "tweetnacl";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/e2ee-crypto.ts
import nacl3 from "tweetnacl";
var MAX_E2EE_TEXT_PLAINTEXT_BYTES = 4 * 1024 * 1024;
var LEGACY_E2EE_FRAME_OVERHEAD_BYTES = nacl3.box.nonceLength + nacl3.box.overheadLength;
var MAX_E2EE_ENCRYPTED_BASE64_CHARACTERS = Math.ceil((MAX_E2EE_TEXT_PLAINTEXT_BYTES + LEGACY_E2EE_FRAME_OVERHEAD_BYTES) / 3) * 4;
function generateKeyPair() {
  return nacl3.box.keyPair();
}
function deriveSharedKey(ourSecretKey, peerPublicKey) {
  return nacl3.box.before(peerPublicKey, ourSecretKey);
}
function publicKeyFromBase64(b64) {
  if (b64.length > 44) {
    throw new Error("Invalid public key: encoded value is too large");
  }
  const key = Uint8Array.from(Buffer.from(b64, "base64"));
  if (key.length !== 32) {
    throw new Error(`Invalid public key: expected 32 bytes, got ${key.length}`);
  }
  return key;
}
function publicKeyToBase64(key) {
  return Buffer.from(key).toString("base64");
}
function encrypt(plaintext, sharedKey) {
  const messageBytes = new TextEncoder().encode(plaintext);
  return Buffer.from(encryptBytes(messageBytes, sharedKey)).toString("base64");
}
function decrypt(encrypted, sharedKey) {
  if (encrypted.length > MAX_E2EE_ENCRYPTED_BASE64_CHARACTERS) {
    return null;
  }
  const bundle = Uint8Array.from(Buffer.from(encrypted, "base64"));
  const plaintext = decryptBytes(bundle, sharedKey);
  return plaintext ? new TextDecoder().decode(plaintext) : null;
}
function encryptBytes(plaintext, sharedKey) {
  const nonce = nacl3.randomBytes(nacl3.box.nonceLength);
  const ciphertext = nacl3.box.after(plaintext, nonce, sharedKey);
  const bundle = new Uint8Array(nonce.length + ciphertext.length);
  bundle.set(nonce);
  bundle.set(ciphertext, nonce.length);
  return bundle;
}
function decryptBytes(bundle, sharedKey) {
  if (bundle.length < nacl3.box.nonceLength + nacl3.box.overheadLength) {
    return null;
  }
  const nonce = bundle.slice(0, nacl3.box.nonceLength);
  const ciphertext = bundle.slice(nacl3.box.nonceLength);
  const plaintext = nacl3.box.open.after(ciphertext, nonce, sharedKey);
  if (!plaintext) {
    return null;
  }
  return plaintext;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/mobile-e2ee-v2-node-key-schedule.ts
import { createHash, hkdfSync } from "node:crypto";
var SALT_LABEL = new TextEncoder().encode("orca-mobile-e2ee/v2/salt\x00");
var INFO_LABEL = new TextEncoder().encode("orca-mobile-e2ee/v2/session\x00");
function deriveMobileE2EEV2KeySchedule(args) {
  requireLength(args.sharedSecret, 32, "shared secret");
  requireLength(args.clientNonce, 32, "client nonce");
  requireLength(args.desktopNonce, 32, "desktop nonce");
  const transcriptHash = sha256(args.transcript);
  const salt = sha256(concatBytes2([SALT_LABEL, args.clientNonce, args.desktopNonce]));
  const info = concatBytes2([INFO_LABEL, transcriptHash]);
  const expanded = new Uint8Array(hkdfSync("sha256", args.sharedSecret, salt, info, 96));
  return {
    mobileToDesktopKey: expanded.slice(0, 32),
    desktopToMobileKey: expanded.slice(32, 64),
    sessionId: expanded.slice(64, 96),
    transcriptHash
  };
}
function sha256(bytes) {
  return new Uint8Array(createHash("sha256").update(bytes).digest());
}
function concatBytes2(parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
function requireLength(bytes, expected, label) {
  if (bytes.length !== expected) {
    throw new Error(`Invalid ${label}: expected ${expected} bytes, got ${bytes.length}`);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/paired-e2ee-node-primitives.ts
var TEXT_DECODER2 = new TextDecoder;
var BASE64_DECODE_TABLE = new Int8Array(128).fill(-1);
{
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (let index = 0;index < alphabet.length; index++) {
    BASE64_DECODE_TABLE[alphabet.charCodeAt(index)] = index;
  }
}
function decodeNodeCanonicalBase64(value, maxEncodedCharacters) {
  const len = value.length;
  if (maxEncodedCharacters !== undefined && len > maxEncodedCharacters || (len & 3) !== 0) {
    return null;
  }
  if (len === 0) {
    return new Uint8Array(0);
  }
  const padding = value.charCodeAt(len - 1) === 61 ? value.charCodeAt(len - 2) === 61 ? 2 : 1 : 0;
  const dataLen = len - padding;
  for (let index = 0;index < dataLen; index++) {
    const code = value.charCodeAt(index);
    if (code >= 128 || BASE64_DECODE_TABLE[code] < 0) {
      return null;
    }
  }
  if (padding > 0) {
    const lastSextet = BASE64_DECODE_TABLE[value.charCodeAt(dataLen - 1)];
    if ((lastSextet & (padding === 2 ? 15 : 3)) !== 0) {
      return null;
    }
  }
  const bytes = Buffer.from(value, "base64");
  return bytes.byteLength === (len >> 2) * 3 - padding ? bytes : null;
}
var AES_GCM_IV_LENGTH2 = 12;
var AES_GCM_TAG_LENGTH2 = 16;
function sealNodeAes256Gcm(plaintext, iv, key, aad) {
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ciphertext = cipher.update(plaintext);
  cipher.final();
  const tag = cipher.getAuthTag();
  const out = new Uint8Array(AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2 + ciphertext.byteLength);
  out.set(iv, 0);
  out.set(tag, AES_GCM_IV_LENGTH2);
  out.set(ciphertext, AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2);
  return out;
}
function openNodeAes256Gcm(frame, iv, key, aad) {
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(aad);
    decipher.setAuthTag(frame.subarray(AES_GCM_IV_LENGTH2, AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2));
    const plaintext = decipher.update(frame.subarray(AES_GCM_IV_LENGTH2 + AES_GCM_TAG_LENGTH2));
    decipher.final();
    return new Uint8Array(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength);
  } catch {
    return null;
  }
}
var NODE_PAIRED_E2EE_PRIMITIVES = {
  generateKeyPair,
  deriveSharedKey,
  randomBytes: (length) => nacl4.randomBytes(length),
  encodeBase64: (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64"),
  decodeBase64: (value) => {
    const buf = Buffer.from(value, "base64");
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  },
  decodeCanonicalBase64: decodeNodeCanonicalBase64,
  decodeUtf8: (bytes) => TEXT_DECODER2.decode(bytes),
  publicKeyFromBase64,
  publicKeyToBase64,
  sealLegacyText: encrypt,
  openLegacyText: decrypt,
  sealLegacyBinary: encryptBytes,
  openLegacyBinary: decryptBytes,
  sealAes256Gcm: sealNodeAes256Gcm,
  openAes256Gcm: openNodeAes256Gcm,
  deriveV2KeySchedule: deriveMobileE2EEV2KeySchedule
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/remote-runtime-e2ee-v2-host-latch.ts
import { existsSync as existsSync2 } from "node:fs";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-content/node-bounded-file-reader.ts
import { closeSync, constants, fstatSync, openSync, readSync, statSync } from "node:fs";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/text/format-bytes.ts
function formatFileSize(bytes, rounding) {
  const kilobytes = rounding === "down" ? Math.floor(bytes / 1024) : Math.ceil(bytes / 1024);
  return kilobytes < 1024 ? `${kilobytes} KB` : formatMegabytesOrLarger(bytes, rounding);
}
function formatMegabytesOrLarger(bytes, rounding) {
  const megabytes = toTenths(bytes, 1024 ** 2, rounding);
  if (Number(megabytes) < 1024) {
    return `${megabytes} MB`;
  }
  const gigabytes = toTenths(bytes, 1024 ** 3, rounding);
  return Number(gigabytes) < 1024 ? `${gigabytes} GB` : `${toTenths(bytes, 1024 ** 4, rounding)} TB`;
}
function toTenths(bytes, unitBytes, rounding) {
  if (rounding === undefined) {
    return (bytes / unitBytes).toFixed(1);
  }
  const tenths = bytes * 10 / unitBytes;
  return ((rounding === "up" ? Math.ceil(tenths) : Math.floor(tenths)) / 10).toFixed(1);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-content/node-bounded-file-reader.ts
var MIN_GROWTH_BYTES = 64 * 1024;

class NodeFileReadTooLargeError extends Error {
  observedBytes;
  maxBytes;
  constructor(observedBytes, maxBytes) {
    super(`File too large: ${formatFileSize(observedBytes)} exceeds ${formatFileSize(maxBytes)} limit`);
    this.observedBytes = observedBytes;
    this.maxBytes = maxBytes;
    this.name = "NodeFileReadTooLargeError";
  }
}

class NodeFileNotRegularError extends Error {
  constructor() {
    super("Expected a regular file");
    this.name = "NodeFileNotRegularError";
  }
}
function validateSize(size, maxBytes) {
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new Error("File has an invalid byte size");
  }
  if (size > maxBytes) {
    throw new NodeFileReadTooLargeError(size, maxBytes);
  }
}
function readNodeFileSyncWithinLimit(filePath, maxBytes, options = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("File read limit must be a non-negative safe integer");
  }
  if (options.regularFileOnly && !statSync(filePath).isFile()) {
    throw new NodeFileNotRegularError;
  }
  const flags = options.regularFileOnly ? constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NONBLOCK) : "r";
  const descriptor = openSync(filePath, flags);
  try {
    const stats = fstatSync(descriptor);
    if (options.regularFileOnly && !stats.isFile()) {
      throw new NodeFileNotRegularError;
    }
    validateSize(stats.size, maxBytes);
    let buffer = Buffer.allocUnsafe(stats.size || Math.min(MIN_GROWTH_BYTES, maxBytes));
    let offset = 0;
    while (true) {
      while (offset < buffer.length) {
        const bytesRead = readSync(descriptor, buffer, offset, buffer.length - offset, offset);
        if (bytesRead === 0) {
          return { buffer: buffer.subarray(0, offset), stats };
        }
        offset += bytesRead;
      }
      const probe = Buffer.allocUnsafe(1);
      const bytesRead = readSync(descriptor, probe, 0, 1, offset);
      if (bytesRead === 0) {
        return { buffer: buffer.subarray(0, offset), stats };
      }
      if (offset >= maxBytes) {
        throw new NodeFileReadTooLargeError(offset + bytesRead, maxBytes);
      }
      const nextCapacity = Math.min(maxBytes, Math.max(MIN_GROWTH_BYTES, buffer.length * 2, offset + bytesRead));
      const expanded = Buffer.allocUnsafe(nextCapacity);
      buffer.copy(expanded, 0, 0, offset);
      expanded[offset] = probe[0];
      buffer = expanded;
      offset += bytesRead;
    }
  } finally {
    closeSync(descriptor);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-file.ts
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync as closeSync2,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync as openSync2,
  rmSync as rmSync2,
  writeFileSync as writeFileSync2
} from "node:fs";
import { dirname as dirname2 } from "node:path";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/file-write/windows-retry-file-operations.ts
import { copyFileSync, renameSync, rmSync } from "node:fs";
var DEFAULT_ATTEMPTS = 6;
function renameFileWithWindowsRetry(source, target, isCurrent = () => true, attempts = DEFAULT_ATTEMPTS) {
  for (let attempt = 1;; attempt++) {
    if (!isCurrent()) {
      return false;
    }
    try {
      renameSync(source, target);
      return true;
    } catch (error) {
      if (!shouldRetryFileOperation(error, attempt, attempts)) {
        throw error;
      }
      sleepSync(attempt * 50);
    }
  }
}
function shouldRetryFileOperation(error, attempt, attempts = DEFAULT_ATTEMPTS) {
  return process.platform === "win32" && attempt < attempts && error instanceof Error && "code" in error && (error.code === "EPERM" || error.code === "EACCES" || error.code === "EBUSY");
}
var sleepBuffer = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  Atomics.wait(sleepBuffer, 0, 0, ms);
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-cache.ts
var SECURE_PATH_HARDENING_CACHE_MAX_ENTRIES = 1024;
var SECURE_PATH_HARDENING_CACHE_KEY_MAX_BYTES = 64 * 1024;
var SECURE_PATH_HARDENING_CACHE_KEYS_MAX_BYTES = 512 * 1024;
var DEFAULT_HARDENING_CACHE_BOUNDS = {
  maxEntries: SECURE_PATH_HARDENING_CACHE_MAX_ENTRIES,
  maxKeyBytes: SECURE_PATH_HARDENING_CACHE_KEY_MAX_BYTES,
  maxTotalKeyBytes: SECURE_PATH_HARDENING_CACHE_KEYS_MAX_BYTES
};

class SecurePathHardeningCache {
  bounds;
  entries = new Map;
  retainedKeyBytes = 0;
  constructor(bounds) {
    this.bounds = bounds;
  }
  get(path) {
    const retained = this.entries.get(path);
    if (!retained) {
      return;
    }
    this.entries.delete(path);
    this.entries.set(path, retained);
    return retained.value;
  }
  set(path, value) {
    const keyBytes = Buffer.byteLength(path, "utf8");
    this.delete(path);
    if (keyBytes > this.bounds.maxKeyBytes || keyBytes > this.bounds.maxTotalKeyBytes || this.bounds.maxEntries <= 0) {
      return false;
    }
    while (this.entries.size >= this.bounds.maxEntries || this.retainedKeyBytes + keyBytes > this.bounds.maxTotalKeyBytes) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) {
        return false;
      }
      this.delete(oldest);
    }
    this.entries.set(path, { value, keyBytes });
    this.retainedKeyBytes += keyBytes;
    return true;
  }
  delete(path) {
    const retained = this.entries.get(path);
    if (!retained) {
      return;
    }
    this.entries.delete(path);
    this.retainedKeyBytes -= retained.keyBytes;
  }
  clear() {
    this.entries.clear();
    this.retainedKeyBytes = 0;
  }
  state() {
    return {
      entries: this.entries.size,
      keyBytes: this.retainedKeyBytes,
      paths: [...this.entries.keys()]
    };
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-report.ts
var consoleReporter = (entry) => {
  if (entry.stage === "recovered") {
    console.info("[secure-path.windows-acl] path hardening recovered", entry);
    return;
  }
  console.warn("[secure-path.windows-acl] failed to restrict path", entry);
};
var reportEntry = consoleReporter;
function reportSecurePathHardening(targetPath, stage, detail) {
  try {
    reportEntry({ targetPath, stage, detail: detail.trim().slice(0, 500) });
  } catch {}
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-hardening-retry-budget.ts
var HARDENING_RETRY_FLOOR_MS = 60000;
var HARDENING_RETRY_CEILING_MS = 30 * 60000;
var monotonicNowMs = () => performance.now();
var HARDENING_THROTTLE_ANNOUNCE_AFTER = 3;
function hardeningRetryDelayMs(attempts) {
  return Math.min(HARDENING_RETRY_FLOOR_MS * 2 ** (attempts - 1), HARDENING_RETRY_CEILING_MS);
}
var hardeningFailures = null;
function failures() {
  hardeningFailures ??= new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
  return hardeningFailures;
}
function mayAttemptHardening(targetPath) {
  const failure = failures().get(targetPath);
  if (!failure) {
    return true;
  }
  return monotonicNowMs() - failure.at >= hardeningRetryDelayMs(failure.attempts);
}
function recordHardeningOutcome(targetPath, restricted) {
  const previous = failures().get(targetPath);
  if (restricted) {
    failures().delete(targetPath);
    if (previous && previous.attempts >= HARDENING_THROTTLE_ANNOUNCE_AFTER) {
      reportSecurePathHardening(targetPath, "recovered", `hardening succeeded again after ${previous.attempts} consecutive failures`);
    }
    return;
  }
  const attempts = (previous?.attempts ?? 0) + 1;
  failures().set(targetPath, { at: monotonicNowMs(), attempts });
  if (attempts === HARDENING_THROTTLE_ANNOUNCE_AFTER) {
    reportSecurePathHardening(targetPath, "throttled", `hardening failed ${attempts} times; backing off toward one retry per ${HARDENING_RETRY_CEILING_MS / 60000} minutes until it succeeds`);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-windows-acl.ts
import { writeFileSync } from "node:fs";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, toNamespacedPath } from "node:path";
import { pathToFileURL } from "node:url";

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/orcad-distribution/orcad-artifacts.ts
var ORCAD_WINDOWS_SECURITY_FILENAME = "windows-security.node";
var ORCAD_SERVER_TARGET_FILENAME = ".server-target";
var ORCAD_NODE_RUNTIME_MARKER_FILENAME = ".runtime-node";
var ORCAD_NODE_PTY_DIR = "node_modules/node-pty";
var ORCAD_CLI_ENTRY_FILENAME = "out/cli/index.js";
var ORCAD_CLI_PACKAGE_FILENAME = "out/package.json";
var ORCAD_NODE_PTY_JS_ARTIFACTS = [
  "package.json",
  "lib/conpty_console_list_agent.js",
  "lib/eventEmitter2.js",
  "lib/index.js",
  "lib/interfaces.js",
  "lib/shared/conout.js",
  "lib/terminal.js",
  "lib/types.js",
  "lib/unixTerminal.js",
  "lib/utils.js",
  "lib/windowsConoutConnection.js",
  "lib/windowsPtyAgent.js",
  "lib/windowsTerminal.js",
  "lib/worker/conoutSocketWorker.js"
].map((file) => `${ORCAD_NODE_PTY_DIR}/${file}`);
var ORCAD_PARCEL_WATCHER_ENTRY = "node_modules/@parcel/watcher/index.js";
var ORCAD_PARCEL_WATCHER_NATIVE = "node_modules/@parcel/watcher/watcher.node";
var ORCAD_EMOJI_SHORTCODE_DATASET = "node_modules/emojibase-data/en/shortcodes/emojibase.json";
var ORCAD_LAUNCHER_FILENAME = "orcad.js";
var ORCAD_SERVER_ENTRY_FILENAME = "orcad-server.js";
var ORCAD_FOREIGN_SQLITE_READER_ENTRY = "foreign-sqlite-reader-entry.js";
var ORCAD_PORT_SCAN_COMMAND_WORKER_ENTRY = "port-scan-command-worker-entry.js";
var ORCAD_SESSION_SCANNER_SERVICE_ENTRY = "session-scanner-service-entry.js";
var ORCAD_SESSION_SEARCH_WORKER_ENTRY = "session-search-worker-entry.js";
var ORCAD_COMPUTER_SIDECAR_ENTRY = "computer-sidecar.js";
var ORCAD_COMPUTER_USE_RUNTIME_ARTIFACTS = [
  "computer-use-linux/runtime.py",
  "computer-use-windows/runtime.ps1"
];
var ORCAD_RIPGREP_LICENSE_ARTIFACTS = [
  "ripgrep/licenses/JEMALLOC-COPYING",
  "ripgrep/licenses/LICENSE-MIT",
  "ripgrep/licenses/LLVM-LIBUNWIND-LICENSE.TXT",
  "ripgrep/licenses/MUSL-COPYRIGHT",
  "ripgrep/licenses/PCRE2-LICENCE.md",
  "ripgrep/licenses/README.md",
  "ripgrep/licenses/RUST-CRATE-NOTICES.txt",
  "ripgrep/licenses/SLJIT-LICENSE",
  "ripgrep/licenses/UNLICENSE"
];
var ORCAD_NATIVE_CHAT_VISUALS_ARTIFACTS = [
  "native-chat-visuals/.claude-plugin/plugin.json",
  "native-chat-visuals/skills/orca-chat-visuals/SKILL.md"
];
var ORCAD_MOBILE_WEB_DIR = "out/mobile-web";
var ORCAD_MOBILE_WEB_MANIFEST = `${ORCAD_MOBILE_WEB_DIR}/manifest.json`;
var ORCAD_ARTIFACTS = [
  { filename: ORCAD_CLI_ENTRY_FILENAME },
  { filename: ORCAD_CLI_PACKAGE_FILENAME },
  { filename: ORCAD_LAUNCHER_FILENAME },
  { filename: ORCAD_SERVER_ENTRY_FILENAME },
  { filename: "parcel-watcher-process-entry.js" },
  { filename: "daemon-entry.js" },
  { filename: "runtime-environment-store-worker-entry.js" },
  { filename: "profile-state-writer-worker-entry.js" },
  { filename: "profile-state-backup-worker-entry.js" },
  { filename: "command-path-directory-worker-entry.js" },
  { filename: ORCAD_FOREIGN_SQLITE_READER_ENTRY },
  { filename: "journal-sql-worker-entry.js" },
  { filename: "journal-sql-reader-entry.js" },
  { filename: "agent-identity-worker-entry.js" },
  { filename: "bots-db-worker-entry.js" },
  { filename: "codex-project-trust-worker-entry.js" },
  { filename: "codex-history-disk-usage-worker-entry.js" },
  { filename: "codex-account-copies-worker-entry.js" },
  { filename: "github-cache-writer-worker-entry.js" },
  { filename: "codex-rollout-history-references-worker-entry.js" },
  { filename: "orchestration-reader-entry.js" },
  { filename: ORCAD_PORT_SCAN_COMMAND_WORKER_ENTRY },
  { filename: ORCAD_SESSION_SCANNER_SERVICE_ENTRY },
  { filename: ORCAD_SESSION_SEARCH_WORKER_ENTRY },
  { filename: "worker-thread-child-process-entry.js" },
  { filename: "claude-profile-setup-worker-entry.js" },
  { filename: "claude-conversation-fork-worker-entry.js" },
  { filename: "usage-scan-worker-entry.js" },
  { filename: "workspace-space-scan-worker-entry.js" },
  { filename: "stt-worker.js" },
  { filename: "google-pdf-text-worker-entry.js" },
  { filename: "browser-cookie-source-sites-worker-entry.js" },
  { filename: ORCAD_COMPUTER_SIDECAR_ENTRY },
  ...ORCAD_COMPUTER_USE_RUNTIME_ARTIFACTS.map((filename) => ({ filename })),
  { filename: ORCAD_SERVER_TARGET_FILENAME },
  { filename: ORCAD_NODE_RUNTIME_MARKER_FILENAME },
  { filename: ORCAD_PARCEL_WATCHER_ENTRY },
  { filename: ORCAD_PARCEL_WATCHER_NATIVE },
  { filename: ORCAD_EMOJI_SHORTCODE_DATASET },
  ...ORCAD_NODE_PTY_JS_ARTIFACTS.map((filename) => ({ filename })),
  ...ORCAD_RIPGREP_LICENSE_ARTIFACTS.map((filename) => ({ filename })),
  ...ORCAD_NATIVE_CHAT_VISUALS_ARTIFACTS.map((filename) => ({ filename })),
  { filename: ORCAD_MOBILE_WEB_MANIFEST }
];
var TARGET_ONLY_ARTIFACTS = new Set([
  ORCAD_SERVER_TARGET_FILENAME,
  ORCAD_NODE_RUNTIME_MARKER_FILENAME,
  ORCAD_PARCEL_WATCHER_NATIVE
]);

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/runtime/bun-compiled-executable.ts
var BUN_VIRTUAL_PATH_RE = /^(?:\/\$bunfs\/|(?:\\\\\?\\)?[A-Za-z]:[\\/](?:~BUN|\$bunfs)[\\/])/i;
function isBunVirtualPath(scriptPath) {
  return typeof scriptPath === "string" && BUN_VIRTUAL_PATH_RE.test(scriptPath);
}
function readBunMain() {
  const bun = Object.getOwnPropertyDescriptor(globalThis, "Bun")?.value;
  if (typeof bun === "object" && bun !== null && "main" in bun && typeof bun.main === "string") {
    return bun.main;
  }
  return;
}
function isBunCompiledExecutable(scriptPath) {
  if (!("bun" in process.versions)) {
    return false;
  }
  if (scriptPath !== undefined) {
    return isBunVirtualPath(scriptPath);
  }
  return isBunVirtualPath(process.argv[1]) || isBunVirtualPath(readBunMain());
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts
var __dirname = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage", __filename = "/home/renan/.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-security-addon.ts";
var WINDOWS_FILE_ALL_ACCESS = 2032127;
var compiledExecutable = isBunCompiledExecutable();
var nativeLookupDirectory = compiledExecutable ? dirname(process.execPath) : basename(__dirname) === "secure-storage" && (basename(__filename) === "windows-security-addon.ts" || basename(__filename) === "windows-security-addon.js") ? join(__dirname, "..") : __dirname;
var requireFromHere = createRequire(compiledExecutable ? join(nativeLookupDirectory, "package.json") : nativeLookupDirectory === __dirname ? __filename : new URL(`../${basename(__filename)}`, pathToFileURL(__filename)));
var loaded = null;
function loadWindowsSecurity() {
  loaded ??= loadOnce();
  return loaded;
}
function loadOnce() {
  if (process.platform !== "win32") {
    return { error: `unsupported on ${process.platform}` };
  }
  const failures = [];
  const candidates = [
    () => join(nativeLookupDirectory, ORCAD_WINDOWS_SECURITY_FILENAME),
    ...compiledExecutable ? [] : [() => join(nativeLookupDirectory, "..", "..", ORCAD_WINDOWS_SECURITY_FILENAME)],
    () => trustedPackagePath(requireFromHere.resolve("@orca/windows-security"), appRoots())
  ];
  for (const candidate of candidates) {
    try {
      const modulePath = candidate();
      return { ...prepare(requireFromHere(modulePath)), modulePath };
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { error: failures.join("; ") };
}
function appRoots() {
  if (compiledExecutable) {
    return [nativeLookupDirectory];
  }
  const checkout = basename(nativeLookupDirectory) === "chunks" ? join(nativeLookupDirectory, "..", "..", "..") : join(nativeLookupDirectory, "..", "..");
  return "resourcesPath" in process && typeof process.resourcesPath === "string" ? [process.resourcesPath, checkout] : [checkout];
}
function trustedPackagePath(resolved, roots) {
  const real = realpathSync(resolved);
  if (roots.some((root) => isInsidePackageRoot(real, realpathSync(root)))) {
    return real;
  }
  throw new Error(`refusing @orca/windows-security outside the app: ${real}`);
}
function isInsidePackageRoot(real, root) {
  const fromRoot = relative(root, real);
  return fromRoot !== "" && !fromRoot.startsWith("..") && !isAbsolute(fromRoot);
}
function prepare(raw) {
  const writes = new Map;
  const inPathOrder = (path, write) => {
    const namespaced = toNamespacedPath(path);
    const key = namespaced.toLowerCase();
    const run = () => write(namespaced);
    const next = (writes.get(key) ?? Promise.resolve()).then(run, run);
    const settled = next.catch(() => {
      return;
    });
    writes.set(key, settled);
    settled.then(() => {
      if (writes.get(key) === settled) {
        writes.delete(key);
      }
    });
    return next;
  };
  return {
    userSid: raw.currentUserSid(),
    addon: {
      getDaclAces: (path) => raw.getDaclAces(toNamespacedPath(path)),
      setDaclSddl: (path, sddl) => raw.setDaclSddl(toNamespacedPath(path), sddl),
      setDaclSddlAsync: (path, sddl) => inPathOrder(path, (namespaced) => raw.setDaclSddlAsync(namespaced, sddl)),
      createFileWithDacl: (path, sddl, data, strict) => raw.createFileWithDacl(toNamespacedPath(path), sddl, data, strict),
      readFileWithDacl: (path, maxBytes) => raw.readFileWithDacl(toNamespacedPath(path), maxBytes),
      readGenericCredential: (target) => raw.readGenericCredential(target),
      writeGenericCredential: (target, user, data) => raw.writeGenericCredential(target, user, data),
      compareAndWriteGenericCredential: (target, user, data, expected) => {
        if (typeof raw.compareAndWriteGenericCredential !== "function") {
          throw new Error("compareAndWriteGenericCredential is unavailable in windows-security");
        }
        return raw.compareAndWriteGenericCredential(target, user, data, expected);
      },
      grantAccess: (path, sid, mask, options) => raw.grantAccess(toNamespacedPath(path), sid, mask, options),
      grantAccessAsync: (path, sid, mask, options) => inPathOrder(path, (namespaced) => raw.grantAccessAsync(namespaced, sid, mask, options)),
      clearStdHandleInheritance: () => raw.clearStdHandleInheritance(),
      spawnDetachedIsolated: (file, commandLine, cwd, environmentBlock, onExit) => raw.spawnDetachedIsolated(file, commandLine, cwd, environmentBlock, onExit),
      isolatedSpawnBreaksAwayFromJob: () => raw.isolatedSpawnBreaksAwayFromJob(),
      tcpClientOwnerAsync: (clientHost, clientPort, serverHost, serverPort) => raw.tcpClientOwnerAsync(clientHost, clientPort, serverHost, serverPort),
      dpapiUnprotectData: (blob) => {
        if (typeof raw.dpapiUnprotectData !== "function" || raw.hasNativeExport?.("dpapiUnprotectData") === false) {
          throw new Error("dpapiUnprotectData is unavailable in windows-security; rebuild the addon");
        }
        return raw.dpapiUnprotectData(blob);
      },
      dpapiProtectData: (data) => {
        if (typeof raw.dpapiProtectData !== "function" || raw.hasNativeExport?.("dpapiProtectData") === false) {
          throw new Error("dpapiProtectData is unavailable in windows-security; rebuild the addon");
        }
        return raw.dpapiProtectData(data);
      },
      hasNativeExport: (name) => typeof raw.hasNativeExport === "function" ? raw.hasNativeExport(name) : typeof Object.getOwnPropertyDescriptor(raw, name)?.value === "function"
    }
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/windows-secure-dacl.ts
var LOCAL_SYSTEM_SID = "S-1-5-18";
var BUILTIN_ADMINISTRATORS_SID = "S-1-5-32-544";
var ACCESS_ALLOWED_ACE_TYPE = 0;
var ACCESS_DENIED_ACE_TYPE = 1;
var OBJECT_INHERIT_ACE = 1;
var CONTAINER_INHERIT_ACE = 2;
var INHERIT_ONLY_ACE = 8;
var GENERIC_ALL = 268435456;
function hardenedDaclSddl(userSid, isDirectory) {
  const flags = isDirectory ? "OICI" : "";
  return `D:P(A;${flags};FA;;;${LOCAL_SYSTEM_SID})(A;${flags};FA;;;${BUILTIN_ADMINISTRATORS_SID})(A;${flags};FA;;;${userSid})`;
}
function findSecureDaclViolation(dacl, userSid, isDirectory) {
  const privateViolation = findPrivateDaclViolation(dacl, userSid);
  if (privateViolation || !dacl) {
    return privateViolation;
  }
  if (!dacl.protected) {
    return "DACL is not protected; the parent still propagates into it";
  }
  const inheritsToChildren = OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE;
  const usable = dacl.aces.some((ace) => ace.type === ACCESS_ALLOWED_ACE_TYPE && ace.sid === userSid && (ace.flags & INHERIT_ONLY_ACE) === 0 && ((ace.mask & GENERIC_ALL) !== 0 || (ace.mask & WINDOWS_FILE_ALL_ACCESS) === WINDOWS_FILE_ALL_ACCESS) && (!isDirectory || (ace.flags & inheritsToChildren) === inheritsToChildren));
  return usable ? null : `missing full control for ${userSid}`;
}
function findPrivateDaclViolation(dacl, userSid) {
  if (!dacl) {
    return "the path has a NULL DACL, which grants everyone everything";
  }
  const unsupported = dacl.aces.find((ace) => ace.type !== ACCESS_ALLOWED_ACE_TYPE && ace.type !== ACCESS_DENIED_ACE_TYPE);
  if (unsupported) {
    return `unsupported ACE type ${unsupported.type}`;
  }
  const allowed = new Set([userSid, LOCAL_SYSTEM_SID, BUILTIN_ADMINISTRATORS_SID]);
  const stranger = dacl.aces.find((ace) => ace.type === ACCESS_ALLOWED_ACE_TYPE && !allowed.has(ace.sid ?? ""));
  if (stranger) {
    return `unexpected rule for ${stranger.sid}`;
  }
  return null;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-windows-acl.ts
function restrictWindowsDirectory(dirPath) {
  const security = securityFor(dirPath);
  return security ? restrictAsync(security, dirPath, true) : Promise.resolve(false);
}
async function restrictAsync(security, targetPath, isDirectory) {
  if (violationOf(security, targetPath, isDirectory) === null) {
    return true;
  }
  try {
    await security.addon.setDaclSddlAsync(targetPath, hardenedDaclSddl(security.userSid, isDirectory));
  } catch (error) {
    reportSecurePathHardening(targetPath, "apply", String(error));
    return false;
  }
  return verifyAfterApply(security, targetPath, isDirectory);
}
function restrictWindowsPathSync(targetPath, isDirectory) {
  const security = securityFor(targetPath);
  if (!security) {
    return false;
  }
  if (violationOf(security, targetPath, isDirectory) === null) {
    return true;
  }
  try {
    security.addon.setDaclSddl(targetPath, hardenedDaclSddl(security.userSid, isDirectory));
  } catch (error) {
    reportSecurePathHardening(targetPath, "apply", String(error));
    return false;
  }
  return verifyAfterApply(security, targetPath, isDirectory);
}
function writeRestrictedWindowsFile(targetPath, contents, strict = false, options = {}) {
  const security = securityFor(targetPath);
  if (!security) {
    if (strict) {
      throw new Error("Private Windows credential-file protection is unavailable.");
    }
    if (!options.ownerOnly) {
      writeFileSync(targetPath, contents, { encoding: "utf-8", mode: 384 });
    }
    return false;
  }
  const data = typeof contents === "string" ? Buffer.from(contents, "utf-8") : contents;
  const sddl = hardenedDaclSddl(security.userSid, false);
  if (!options.ownerOnly) {
    security.addon.createFileWithDacl(targetPath, sddl, data, strict);
    return verifyAfterApply(security, targetPath, false);
  }
  security.addon.createFileWithDacl(targetPath, sddl, Buffer.alloc(0), strict);
  if (!verifyAfterApply(security, targetPath, false)) {
    return false;
  }
  writeFileSync(targetPath, data, { flag: "r+" });
  return true;
}
function verifyAfterApply(security, targetPath, isDirectory) {
  const invalid = violationOf(security, targetPath, isDirectory);
  if (invalid) {
    reportSecurePathHardening(targetPath, "verify", invalid);
    return false;
  }
  return true;
}
function violationOf(security, targetPath, isDirectory) {
  try {
    return findSecureDaclViolation(security.addon.getDaclAces(targetPath), security.userSid, isDirectory);
  } catch (error) {
    return String(error);
  }
}
var reportedLoadFailure = false;
function securityFor(targetPath) {
  const loaded = loadWindowsSecurity();
  if ("error" in loaded) {
    if (!reportedLoadFailure) {
      reportedLoadFailure = true;
      reportSecurePathHardening(targetPath, "addon", loaded.error);
    }
    return null;
  }
  return loaded;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-path-metadata-snapshot.ts
import { statSync as statSync2 } from "node:fs";
function getHardenedPathCacheEntry(targetPath, isDirectory) {
  try {
    const stats = statSync2(targetPath);
    if (stats.isDirectory() !== isDirectory) {
      return null;
    }
    return {
      isDirectory,
      dev: stats.dev,
      ino: stats.ino,
      size: stats.size,
      mode: stats.mode & 4095,
      ctimeMs: stats.ctimeMs,
      mtimeMs: stats.mtimeMs,
      birthtimeMs: stats.birthtimeMs
    };
  } catch {
    return null;
  }
}
function hardenedPathCacheEntriesMatch(a, b) {
  return a.isDirectory === b.isDirectory && a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mode === b.mode && a.ctimeMs === b.ctimeMs && a.mtimeMs === b.mtimeMs && a.birthtimeMs === b.birthtimeMs;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/secure-storage/secure-file.ts
var UNSUPPORTED_DIRECTORY_FSYNC_CODES = new Set(["EINVAL", "ENOTSUP", "EOPNOTSUPP"]);
var hardenedPathsThisProcess = new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
var hardenedDirectoryPathsThisProcess = new SecurePathHardeningCache(DEFAULT_HARDENING_CACHE_BOUNDS);
function hardenWindowsDirectoryOnce(dirPath) {
  if (hardenedDirectoryPathsThisProcess.get(dirPath) || !mayAttemptHardening(dirPath)) {
    return;
  }
  hardenedDirectoryPathsThisProcess.set(dirPath, true);
  restrictWindowsDirectory(dirPath).then((restricted) => {
    recordHardeningOutcome(dirPath, restricted);
    if (!restricted) {
      hardenedDirectoryPathsThisProcess.delete(dirPath);
    }
  });
}
function hardenSecurePathOnce(targetPath, isDirectory) {
  if (isDirectory && process.platform === "win32") {
    hardenWindowsDirectoryOnce(targetPath);
    return true;
  }
  const currentEntry = getHardenedPathCacheEntry(targetPath, isDirectory);
  if (!currentEntry) {
    hardenedPathsThisProcess.delete(targetPath);
  }
  const cachedEntry = hardenedPathsThisProcess.get(targetPath);
  if (currentEntry && cachedEntry && hardenedPathCacheEntriesMatch(currentEntry, cachedEntry)) {
    return true;
  }
  if (process.platform === "win32") {
    return hardenExistingWindowsFile(targetPath);
  }
  const mode = isDirectory ? 448 : 384;
  if (currentEntry?.mode === mode) {
    hardenedPathsThisProcess.set(targetPath, currentEntry);
    return true;
  }
  chmodSync(targetPath, mode);
  rememberHardenedPath(targetPath, isDirectory);
  return true;
}
function hardenExistingWindowsFile(targetPath) {
  if (!mayAttemptHardening(targetPath)) {
    return false;
  }
  const restricted = restrictWindowsPathSync(targetPath, false);
  recordHardeningOutcome(targetPath, restricted);
  if (restricted) {
    rememberHardenedPath(targetPath, false);
  }
  return restricted;
}
function writeSecureJsonFile(targetPath, value, options = {}) {
  return writeSecureFile(targetPath, JSON.stringify(value, null, 2), options);
}
function writeSecureFile(targetPath, contents, options = {}) {
  const dir = dirname2(targetPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true, mode: 448 });
  }
  hardenSecurePathOnce(dir, true);
  const tmpFile = `${targetPath}.${process.pid}.${Date.now()}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    const restricted = process.platform === "win32" ? writeRestrictedWindowsFile(tmpFile, contents, false, { ownerOnly: options.ownerOnly }) : writeModeRestrictedFile(tmpFile, contents);
    if (options.ownerOnly && !restricted) {
      rmSync2(tmpFile, { force: true });
      return false;
    }
    if (options.durable) {
      fsyncFileSync(tmpFile);
    }
    if (!renameFileWithWindowsRetry(tmpFile, targetPath, options.shouldPublish)) {
      rmSync2(tmpFile, { force: true });
      return false;
    }
    options.onPublished?.();
    if (restricted) {
      rememberHardenedPath(targetPath, false);
      recordHardeningOutcome(targetPath, true);
    }
    if (options.durable) {
      bestEffortFsyncDirectorySync(dir);
    }
    return restricted;
  } catch (error) {
    rmSync2(tmpFile, { force: true });
    throw error;
  }
}
function writeModeRestrictedFile(tmpFile, contents) {
  writeFileSync2(tmpFile, contents, { encoding: "utf-8", mode: 384 });
  chmodSync(tmpFile, 384);
  return true;
}
function fsyncPathSync(path, flags) {
  const descriptor = openSync2(path, flags);
  try {
    fsyncSync(descriptor);
  } finally {
    closeSync2(descriptor);
  }
}
function fsyncFileSync(path) {
  fsyncPathSync(path, process.platform === "win32" ? "r+" : "r");
}
function bestEffortFsyncDirectorySync(directory) {
  if (process.platform === "win32") {
    return;
  }
  try {
    fsyncPathSync(directory, "r");
  } catch (error) {
    if (error instanceof Error && UNSUPPORTED_DIRECTORY_FSYNC_CODES.has(error.code ?? "")) {
      return;
    }
    throw error;
  }
}
function rememberHardenedPath(targetPath, isDirectory) {
  const entry = getHardenedPathCacheEntry(targetPath, isDirectory);
  if (entry) {
    hardenedPathsThisProcess.set(targetPath, entry);
  } else {
    hardenedPathsThisProcess.delete(targetPath);
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/remote-runtime-e2ee-v2-host-latch.ts
var MAX_LATCHED_HOSTS = 512;
var MAX_FILE_BYTES = 64 * 1024;
var MAX_HOST_KEY_LENGTH = 128;
var configured = null;
function remoteRuntimeE2EEV2HostLatchStore() {
  configured ??= { userDataPath: null, store: createNodeE2EEV2HostLatchStore(null) };
  return configured.store;
}
function createNodeE2EEV2HostLatchStore(filePath) {
  let latched = null;
  const load = () => {
    const current = latched ?? new Set;
    for (const key of readLatchedHosts(filePath)) {
      current.add(key);
    }
    latched = current;
    return current;
  };
  return {
    hydrate: async () => {
      load();
    },
    isLatched: (hostPublicKeyB64) => (latched ?? load()).has(hostPublicKeyB64),
    latch: (hostPublicKeyB64) => {
      const current = latched ?? load();
      if (!hostPublicKeyB64 || current.has(hostPublicKeyB64)) {
        return;
      }
      current.add(hostPublicKeyB64);
      persist(filePath, load());
    },
    unlatch: (hostPublicKeyB64) => {
      const current = load();
      if (current.delete(hostPublicKeyB64)) {
        persist(filePath, current);
      }
    }
  };
}
function persist(filePath, hosts) {
  if (!filePath) {
    return;
  }
  try {
    writeSecureJsonFile(filePath, { version: 1, hosts: [...hosts].slice(-MAX_LATCHED_HOSTS) });
  } catch (error) {
    console.warn("[remote-runtime] Could not save the E2EE v2 host list:", error);
  }
}
function readLatchedHosts(filePath) {
  if (!filePath || !existsSync2(filePath)) {
    return [];
  }
  try {
    const parsed = JSON.parse(readNodeFileSyncWithinLimit(filePath, MAX_FILE_BYTES).buffer.toString("utf8"));
    const hosts = typeof parsed === "object" && parsed !== null && "hosts" in parsed ? parsed.hosts : null;
    return Array.isArray(hosts) ? hosts.filter((key) => typeof key === "string" && key.length > 0 && key.length <= MAX_HOST_KEY_LENGTH) : [];
  } catch {
    return [];
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-client-framing.ts
var V2_REFUSAL_MEMORY_MS = 30 * 60000;
var UNSUPPORTED_HELLO_CLOSE_CODE = 4001;
var policies = new Map;
var aes256GcmHosts = new Set;
function observeRemoteRuntimeHostStatusCapabilities(hostPublicKeyB64, statusResult) {
  if (!hostPublicKeyB64 || !statusResult || typeof statusResult !== "object" || !("runtimeId" in statusResult) || typeof statusResult.runtimeId !== "string" || !("capabilities" in statusResult) || !Array.isArray(statusResult.capabilities)) {
    return;
  }
  if (statusResult.capabilities.includes(E2EE_V2_AES256GCM_RUNTIME_CAPABILITY)) {
    aes256GcmHosts.add(hostPublicKeyB64);
  } else {
    aes256GcmHosts.delete(hostPublicKeyB64);
  }
}
function framingPolicyFor(hostPublicKeyB64, store) {
  const now = Date.now();
  const existing = policies.get(hostPublicKeyB64);
  if (existing?.store === store && now - existing.createdAt < V2_REFUSAL_MEMORY_MS) {
    return existing.policy;
  }
  const policy = createPairedE2EEFramingPolicy(hostPublicKeyB64, store);
  policies.set(hostPublicKeyB64, { policy, store, createdAt: now });
  return policy;
}
function createRemoteRuntimeClientHandshake(hostPublicKeyB64, options = {}) {
  const store = remoteRuntimeE2EEV2HostLatchStore();
  const policy = framingPolicyFor(hostPublicKeyB64, store);
  const latched = store.isLatched(hostPublicKeyB64) === true;
  const framing = options.latchedHostCheck ? "legacy" : latched ? "v2" : options.probeV2 ? policy.framingForNextDial() : "legacy";
  const offeredAes256Gcm = framing === "v2" && aes256GcmHosts.has(hostPublicKeyB64);
  const handshake = createPairedE2EEClientHandshake({
    primitives: NODE_PAIRED_E2EE_PRIMITIVES,
    hostPublicKeyB64,
    framing,
    transport: "direct",
    ...offeredAes256Gcm ? { ciphers: ["aes-256-gcm", "xsalsa20-poly1305"] } : {},
    ...options.latchedHostCheck ? {} : { legacyGate: policy },
    v2TokenCapabilities: true,
    parseJson: parseRemoteRuntimeJsonText,
    serializeJson: serializeRemoteRuntimePayload
  });
  let readyAccepted = false;
  let authShapeRefused = false;
  return {
    ...handshake,
    observeStatusResult: (result) => observeRemoteRuntimeHostStatusCapabilities(hostPublicKeyB64, result),
    acceptReadyText: (frame) => {
      const verdict = handshake.acceptReadyText(frame);
      readyAccepted ||= verdict === "accepted";
      return verdict;
    },
    classifyAuthReply: (plaintext) => {
      const reply = handshake.classifyAuthReply(plaintext);
      if (handshake.framing === "v2" && reply.kind === "authenticated") {
        policy.noteV2Authenticated();
      }
      authShapeRefused ||= reply.kind === "rejected" && reply.errorCode === "bad_auth";
      return reply;
    },
    v2Refusal: (error) => {
      const helloRefused = !readyAccepted && error instanceof RemoteRuntimeClientError && error.closeCode === UNSUPPORTED_HELLO_CLOSE_CODE;
      if (handshake.framing !== "v2" || !helloRefused && !authShapeRefused) {
        return null;
      }
      if (offeredAes256Gcm && helloRefused) {
        aes256GcmHosts.delete(hostPublicKeyB64);
        return "cipher-fallback";
      }
      if (policy.helloRefusalIsAuthFailure()) {
        return "latched-host";
      }
      policy.noteV2HelloRefused();
      return policy.framingForNextDial() === "legacy" ? "older-host" : null;
    }
  };
}
async function withRemoteRuntimeFramingFallback(hostPublicKeyB64, dial) {
  const first = createRemoteRuntimeClientHandshake(hostPublicKeyB64, { probeV2: true });
  try {
    return await dial.attempt(first);
  } catch (error) {
    const refusal = dial.signal?.aborted ? null : first.v2Refusal(error);
    if (!refusal) {
      throw error;
    }
    if (refusal === "latched-host" && !await latchedHostPredatesV2Token(hostPublicKeyB64, dial)) {
      throw latchedHostRefusalError(error);
    }
  }
  return await dial.attempt(createRemoteRuntimeClientHandshake(hostPublicKeyB64, { probeV2: true }));
}
async function latchedHostPredatesV2Token(hostPublicKeyB64, dial) {
  let status;
  try {
    status = await dial.readStatus(createRemoteRuntimeClientHandshake(hostPublicKeyB64, { latchedHostCheck: true }));
  } catch (error) {
    if (isCredentialRefusal(error)) {
      throw error;
    }
    return false;
  }
  const capabilities = status.ok ? status.result.capabilities ?? [] : null;
  if (!capabilities || capabilities.includes(E2EE_V2_TOKEN_CAPABILITIES_RUNTIME_CAPABILITY)) {
    return false;
  }
  const store = remoteRuntimeE2EEV2HostLatchStore();
  store.unlatch(hostPublicKeyB64);
  framingPolicyFor(hostPublicKeyB64, store).noteV2HelloRefused();
  return true;
}
function latchedHostRefusalError(error) {
  const message = "This remote Orca runtime used newer encryption (E2EE v2) before and now refuses it. " + "Update Orca on that host. If it is already up to date, something between this computer " + "and the host is interfering with the connection.";
  return error instanceof RemoteRuntimeClientError ? new RemoteRuntimeClientError(error.code, message, {
    data: error.data,
    pairingStage: error.pairingStage,
    closeCode: error.closeCode
  }) : new Error(message);
}
function isCredentialRefusal(error) {
  return error instanceof RemoteRuntimeClientError && error.code === "unauthorized" && error.pairingStage === "access-grant";
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-connect-bound.ts
var REMOTE_RUNTIME_CONNECT_TIMEOUT_MS = 12000;
var WS_HANDSHAKE_TIMEOUT_MESSAGE = "Opening handshake has timed out";
var REMOTE_RUNTIME_CLOSE_TIMEOUT_MS = 1000;
var REMOTE_RUNTIME_CONNECT_FAILURE_PHRASE = "Could not connect to the remote Orca runtime";
function remoteRuntimeConnectOptions(options, connectTimeoutMs) {
  return {
    ...options ?? {},
    handshakeTimeout: typeof connectTimeoutMs === "number" && Number.isFinite(connectTimeoutMs) && connectTimeoutMs > 0 ? connectTimeoutMs : REMOTE_RUNTIME_CONNECT_TIMEOUT_MS,
    closeTimeout: REMOTE_RUNTIME_CLOSE_TIMEOUT_MS
  };
}
var DISPLAYABLE_ENDPOINT_HOST_RE = /^(?:\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;
function endpointForDisplay(endpoint) {
  try {
    const { protocol, host } = new URL(endpoint);
    return DISPLAYABLE_ENDPOINT_HOST_RE.test(host) ? `${protocol}//${host}` : "the paired endpoint";
  } catch {
    return "the paired endpoint";
  }
}
function isRemoteRuntimeConnectTimeout(error) {
  return error instanceof Error && error.message === WS_HANDSHAKE_TIMEOUT_MESSAGE;
}
function remoteRuntimeConnectFailureMessage(error, endpoint) {
  if (!isRemoteRuntimeConnectTimeout(error)) {
    return `${REMOTE_RUNTIME_CONNECT_FAILURE_PHRASE}.`;
  }
  return `${REMOTE_RUNTIME_CONNECT_FAILURE_PHRASE} at ${endpointForDisplay(endpoint)}: the host ` + "did not answer, so anything running on it is unverifiable.";
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-prepared-request-admission.ts
var processRequestAdmissions = new Set;
function prepareRemoteRuntimeRequest(pendingRequests, serialize) {
  if (pendingRequests.size >= REMOTE_RUNTIME_MAX_PENDING_REQUESTS || processRequestAdmissions.size >= REMOTE_RUNTIME_MAX_PROCESS_PENDING_REQUESTS) {
    throw remoteRuntimeRequestBusyError();
  }
  const serializedRequest = serialize();
  const retainedBytes = retainedRemoteRuntimeJsonStringBytes(serializedRequest);
  let alreadyRetainedBytes = 0;
  for (const pending of pendingRequests.values()) {
    alreadyRetainedBytes += pending.preparedRequest?.retainedBytes ?? 0;
  }
  if (retainedBytes > REMOTE_RUNTIME_MAX_PENDING_RPC_BYTES - alreadyRetainedBytes) {
    throw remoteRuntimeRequestBusyError();
  }
  const releaseProcessAdmission = reserveProcessRequestAdmission(retainedBytes);
  if (!releaseProcessAdmission) {
    throw remoteRuntimeRequestBusyError();
  }
  return { retainedBytes, serializedRequest, releaseProcessAdmission };
}
function takeRemoteRuntimePreparedRequest(pending) {
  const prepared = pending.preparedRequest;
  if (!prepared || prepared.serializedRequest === null) {
    return null;
  }
  const serializedRequest = prepared.serializedRequest;
  prepared.serializedRequest = null;
  return serializedRequest;
}
function releaseRemoteRuntimePreparedRequest(pending) {
  const prepared = pending.preparedRequest;
  if (!prepared) {
    return;
  }
  prepared.serializedRequest = null;
  prepared.releaseProcessAdmission();
  prepared.retainedBytes = 0;
  pending.preparedRequest = null;
}
function remoteRuntimeRequestBusyError() {
  return new RemoteRuntimeClientError("remote_runtime_busy", "Remote runtime request limit reached; retry after pending requests finish.");
}
function reserveProcessRequestAdmission(retainedBytes) {
  let alreadyRetainedBytes = 0;
  for (const admission of processRequestAdmissions) {
    alreadyRetainedBytes += admission.retainedBytes;
  }
  if (processRequestAdmissions.size >= REMOTE_RUNTIME_MAX_PROCESS_PENDING_REQUESTS || retainedBytes > REMOTE_RUNTIME_MAX_PROCESS_PENDING_RPC_BYTES - alreadyRetainedBytes) {
    return null;
  }
  const admission = { retainedBytes };
  processRequestAdmissions.add(admission);
  return () => {
    admission.retainedBytes = 0;
    processRequestAdmissions.delete(admission);
  };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/e2ee/node/paired-e2ee-node-compressed-frame.ts
import { gunzipSync } from "node:zlib";
var utf82 = new TextDecoder;
var NODE_COMPRESSED_FRAME_CODEC = {
  gunzip: (gzipped, outputLimit) => {
    const bytes = gunzipSync(gzipped, { maxOutputLength: outputLimit });
    return bytes.byteLength === bytes.buffer.byteLength ? bytes : new Uint8Array(bytes);
  },
  decodeUtf8: (bytes) => utf82.decode(bytes)
};

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/remote-runtime-sealed-frame.ts
function readSealedFrame(data, isBinary) {
  if (!isBinary) {
    return data.toString();
  }
  if (Array.isArray(data)) {
    return Buffer.concat(data);
  }
  return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}
function acceptSealedReady(handshake, frame) {
  return typeof frame === "string" ? handshake.acceptReadyText(frame) : "invalid";
}
var SEALED_FRAME_FAILURE_MESSAGES = {
  undecryptable: "Remote Orca runtime returned an undecryptable frame.",
  corrupt_compressed: "Remote Orca runtime returned a corrupt compressed frame.",
  unexpected_binary: "Remote Orca runtime returned an unexpected binary frame."
};
function openSealedFrame(handshake, frame) {
  if (typeof frame === "string") {
    const text = handshake.channel.openText(frame);
    return text === null ? failed("undecryptable") : { kind: "text", text };
  }
  const bytes = handshake.channel.openBinary(frame);
  if (!bytes) {
    return failed("undecryptable");
  }
  if (handshake.framing !== "v2") {
    return { kind: "binary", bytes };
  }
  try {
    return inflateCompressedFrame(bytes, NODE_COMPRESSED_FRAME_CODEC) ?? { kind: "binary", bytes };
  } catch {
    return failed("corrupt_compressed");
  }
}
function openSealedText(handshake, frame) {
  const opened = openSealedFrame(handshake, frame);
  if (opened.kind === "text") {
    return opened;
  }
  const failure = opened.kind === "binary" ? "unexpected_binary" : opened.failure;
  return { kind: "failed", message: SEALED_FRAME_FAILURE_MESSAGES[failure] };
}
function failed(failure) {
  return { kind: "failed", failure };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-response-router.ts
class RemoteRuntimeRequestResponseRouter {
  options;
  state = "awaiting_ready";
  awaitingRequestId;
  awaitingStatus;
  constructor(options) {
    this.options = options;
    this.awaitingRequestId = options.statusRequestId ?? options.requestId;
    this.awaitingStatus = options.statusRequestId !== null;
  }
  get pairingStage() {
    return this.state === "awaiting_ready" ? "connect" : this.state === "awaiting_authenticated" ? "host-identity" : "runtime";
  }
  handleFrame(frame) {
    if (this.state === "awaiting_ready") {
      this.handleReadyFrame(frame);
      return;
    }
    const opened = openSealedText(this.options.handshake, frame);
    if (opened.kind === "failed") {
      this.options.finishError(new RemoteRuntimeClientError("invalid_runtime_response", opened.message, {
        pairingStage: this.state === "awaiting_authenticated" ? "host-identity" : this.pairingStage
      }));
      return;
    }
    const plaintext = opened.text;
    if (this.state === "awaiting_authenticated") {
      this.handleAuthenticatedFrame(plaintext);
      return;
    }
    this.handleRpcFrame(plaintext);
  }
  handleReadyFrame(frame) {
    const readyFrame = acceptSealedReady(this.options.handshake, frame);
    if (readyFrame !== "accepted") {
      this.options.finishError(new RemoteRuntimeClientError("invalid_runtime_response", readyFrame === "invalid" ? "Remote Orca runtime returned an invalid E2EE handshake frame." : "Remote Orca runtime returned an unexpected E2EE handshake frame.", { pairingStage: "host-identity" }));
      return;
    }
    this.state = "awaiting_authenticated";
    this.sendAuth();
  }
  async sendAuth() {
    let frame;
    try {
      frame = await this.options.sealAuth();
    } catch (error) {
      this.options.finishError(error instanceof Error ? error : new RemoteRuntimeClientError("runtime_error", String(error)));
      return;
    }
    if (!this.options.isSettled()) {
      this.options.send(frame);
    }
  }
  handleAuthenticatedFrame(plaintext) {
    const authenticated = this.options.handshake.classifyAuthReply(plaintext);
    if (authenticated.kind === "invalid") {
      this.options.finishError(new RemoteRuntimeClientError("invalid_runtime_response", "Remote Orca runtime returned an invalid E2EE auth frame.", { pairingStage: "host-identity" }));
      return;
    }
    if (authenticated.kind !== "authenticated") {
      const code = authenticated.errorCode === "unauthorized" ? "unauthorized" : "invalid_runtime_response";
      this.options.finishError(new RemoteRuntimeClientError(code, "Remote Orca runtime rejected the pairing token.", {
        pairingStage: code === "unauthorized" ? "access-grant" : "host-identity"
      }));
      return;
    }
    this.state = "ready";
    if (this.options.serializedStatusRequest) {
      this.options.send(this.options.handshake.channel.sealText(this.options.serializedStatusRequest));
      return;
    }
    this.options.sendRequestedRpc();
  }
  handleRpcFrame(plaintext) {
    let raw;
    try {
      raw = parseRemoteRuntimeReplyText(plaintext);
    } catch (error) {
      this.options.finishError(unparsedRemoteRuntimeFrameError(error, { pairingStage: "runtime" }));
      return;
    }
    if (isKeepaliveFrame(raw)) {
      this.options.refreshTimeout();
      return;
    }
    const parsed = RuntimeRpcEnvelopeSchema.safeParse(raw);
    if (!parsed.success || "_keepalive" in parsed.data) {
      this.invalidResponse("Remote Orca runtime returned an invalid response frame.");
      return;
    }
    if (parsed.data.id !== this.awaitingRequestId) {
      this.invalidResponse("Remote Orca runtime returned a mismatched response id.");
      return;
    }
    if (this.awaitingStatus && this.options.validateStatus) {
      try {
        this.options.validateStatus(parsed.data);
      } catch (error) {
        this.options.finishError(error instanceof Error ? error : new RemoteRuntimeClientError("runtime_error", String(error)));
        return;
      }
      this.awaitingStatus = false;
      this.awaitingRequestId = this.options.requestId;
      this.options.refreshTimeout();
      if (parsed.data.ok) {
        this.options.handshake.observeStatusResult?.(parsed.data.result);
      }
      this.options.sendRequestedRpc(parsed.data.ok ? parsed.data.result : undefined);
      return;
    }
    this.options.finishResponse(parsed.data);
  }
  invalidResponse(message) {
    this.options.finishError(new RemoteRuntimeClientError("invalid_runtime_response", message, {
      pairingStage: "runtime"
    }));
  }
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-preparation.ts
import { randomUUID } from "node:crypto";
function serializePreparedRemoteRuntimeRequest(serialize, params, envelope, prepareRequest) {
  if (!prepareRequest) {
    return serialize(params, envelope);
  }
  let measured;
  const selected = prepareRequest({
    params,
    envelope,
    measure: (candidateParams, candidateEnvelope) => {
      const serialized = serialize(candidateParams, candidateEnvelope);
      measured = { params: candidateParams, envelope: candidateEnvelope, serialized };
      return Buffer.byteLength(serialized, "utf8");
    }
  });
  return measured && measured.params === selected.params && measured.envelope === selected.envelope ? measured.serialized : serialize(selected.params, selected.envelope);
}
async function prepareCurrentRuntimeRequest(args) {
  for (;; ) {
    const commit = await args.guard?.(args.connection);
    if (!args.current()) {
      return;
    }
    if (performance.now() >= args.deadline) {
      args.expire();
      return;
    }
    if (commit?.() !== false) {
      args.consume();
      return;
    }
  }
}
function prepareRuntimeSocketRequest(connection, method, params, envelope, prepareRequest, validateStatus, selectAfterStatus) {
  const requestId = randomUUID();
  const statusRequestId = validateStatus ? randomUUID() : null;
  const serializedStatusRequest = statusRequestId ? serializeRemoteRuntimePayload({
    id: statusRequestId,
    deviceToken: pairedRuntimeConnectionToken(connection),
    method: "status.get"
  }) : null;
  const prepare = (selectedParams) => prepareRemoteRuntimeRequest(new Map, () => serializePreparedRemoteRuntimeRequest((selected, selectedEnvelope) => serializeRemoteRuntimeRpcRequest({
    requestId,
    deviceToken: pairedRuntimeConnectionToken(connection),
    method,
    params: selected,
    envelope: selectedEnvelope
  }), selectedParams, envelope, prepareRequest));
  const pendingRequest = {
    preparedRequest: selectAfterStatus && serializedStatusRequest ? prepareRemoteRuntimeRequest(new Map, () => serializedStatusRequest) : prepare(params)
  };
  return { requestId, statusRequestId, serializedStatusRequest, prepare, pendingRequest };
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/concurrency/timer-delay.ts
var MAX_TIMER_DELAY_MS = 2147483647;
function isSafeTimerDelayMs(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_TIMER_DELAY_MS;
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-own-socket.ts
async function sendRemoteRuntimeRequestOnOwnSocket(connection, method, params, timeoutMs, envelope, validateStatus, signal, clientCapabilities = [], requestSelection, prepareRequest, latchedHostCheck, prepareGuard, responseTimeoutMs) {
  throwIfSignalAborted(signal);
  if (!isSafeTimerDelayMs(timeoutMs) || !isSafeTimerDelayMs(responseTimeoutMs ?? timeoutMs)) {
    throw new RemoteRuntimeClientError("invalid_argument", `Runtime request timeout must be an integer between 0 and ${MAX_TIMER_DELAY_MS}ms.`);
  }
  const { requestId, statusRequestId, serializedStatusRequest, prepare, pendingRequest } = prepareRuntimeSocketRequest(connection, method, params, envelope, prepareRequest, Boolean(validateStatus), Boolean(requestSelection));
  const attempt = (handshake) => new Promise((resolve, reject) => {
    let settled = false;
    let ws = null;
    let router;
    let keyedRequestUnsent = Boolean(envelope?.orchestrationRequestId);
    const cleanupSocketListeners = () => {
      signal?.removeEventListener("abort", onAbort);
      const socket = ws;
      if (!socket) {
        return;
      }
      socket.off("open", onOpen);
      socket.off("error", onError);
      socket.off("close", onClose);
      socket.off("message", onMessage);
      if (socket.readyState !== WebSocket.CLOSED) {
        socket.on("error", ignoreSettledRemoteRuntimeSocketError);
      }
    };
    let phaseTimeoutMs = timeoutMs;
    let deadline = performance.now() + timeoutMs;
    let timeout = setTimeout(onTimeout, timeoutMs);
    function onTimeout() {
      finishError(new RemoteRuntimeClientError("runtime_timeout", "Timed out waiting for the remote Orca runtime to respond.", {
        pairingStage: router.pairingStage,
        data: keyedRequestUnsent ? { requestSent: false } : undefined
      }));
    }
    function onAbort() {
      finishError(abortSignalReason(signal));
    }
    function refreshTimeout() {
      deadline = performance.now() + phaseTimeoutMs;
      const refreshableTimeout = timeout;
      if (typeof refreshableTimeout.refresh === "function") {
        refreshableTimeout.refresh();
        return;
      }
      clearTimeout(timeout);
      timeout = setTimeout(onTimeout, phaseTimeoutMs);
    }
    function startResponseWait() {
      if (responseTimeoutMs !== undefined) {
        phaseTimeoutMs = responseTimeoutMs;
        deadline = performance.now() + phaseTimeoutMs;
        clearTimeout(timeout);
        timeout = setTimeout(onTimeout, phaseTimeoutMs);
      }
    }
    const finish = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      try {
        cleanupSocketListeners();
        result.ok ? ws?.close() : ws?.terminate();
      } catch {}
      if (result.ok === false) {
        reject(result.error);
      } else {
        resolve(result.response);
      }
    };
    const finishError = (error) => finish({ ok: false, error });
    const finishResponse = (response) => finish({ ok: true, response });
    let preparingSend = false;
    function sendRequestedRpc(status) {
      if (settled || preparingSend) {
        return;
      }
      preparingSend = true;
      startResponseWait();
      sendPreparedRpc(status);
    }
    async function sendPreparedRpc(status) {
      try {
        if (requestSelection) {
          const selectedParams = requestSelection.paramsForStatus(status);
          releaseRemoteRuntimePreparedRequest(pendingRequest);
          pendingRequest.preparedRequest = prepare(selectedParams);
        }
        await prepareCurrentRuntimeRequest({
          connection,
          guard: prepareGuard,
          current: () => !settled && !signal?.aborted && ws?.readyState === WebSocket.OPEN,
          deadline,
          expire: onTimeout,
          consume: () => {
            const request = takeRemoteRuntimePreparedRequest(pendingRequest);
            if (request === null) {
              throw new RemoteRuntimeClientError("remote_runtime_unavailable", "Remote Orca runtime request was released before it could be sent.");
            }
            const frame = handshake.channel.sealText(request);
            requestSelection?.onDispatch?.();
            keyedRequestUnsent = false;
            ws?.send(frame);
          }
        });
      } catch (error) {
        finishError(error instanceof Error ? error : new Error(String(error)));
      }
    }
    router = new RemoteRuntimeRequestResponseRouter({
      handshake,
      sealAuth: () => handshake.sealAuth(connection.credential, {
        clientCapabilities: remoteRuntimeClientCapabilities(clientCapabilities)
      }),
      isSettled: () => settled,
      serializedStatusRequest,
      requestId,
      statusRequestId,
      validateStatus,
      send: (frame) => ws?.send(frame),
      sendRequestedRpc,
      refreshTimeout,
      finishError,
      finishResponse
    });
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    const dial = () => {
      if (settled || signal?.aborted) {
        return;
      }
      try {
        ws = new WebSocket(connection.endpoint, remoteRuntimeConnectOptions({ maxPayload: REMOTE_RUNTIME_MAX_WEBSOCKET_FRAME_BYTES }));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return finishError(new RemoteRuntimeClientError("invalid_argument", `Invalid remote endpoint: ${message}`));
      }
      ws.once("open", onOpen);
      ws.once("error", onError);
      ws.on("close", onClose);
      ws.on("message", onMessage);
    };
    if (prepareGuard) {
      const prepareDial = () => prepareCurrentRuntimeRequest({
        connection,
        guard: prepareGuard,
        current: () => !settled && !signal?.aborted,
        deadline,
        expire: onTimeout,
        consume: dial
      });
      prepareDial().catch((error) => finishError(error instanceof Error ? error : new Error(String(error))));
    } else {
      dial();
    }
    function onOpen() {
      ws?.send(handshake.helloText());
    }
    function onError(error) {
      finishError(new RemoteRuntimeClientError("remote_runtime_unavailable", remoteRuntimeConnectFailureMessage(error, connection.endpoint), { pairingStage: router.pairingStage }));
    }
    function onClose(code, reason) {
      if (!settled) {
        finishError(new RemoteRuntimeClientError("remote_runtime_unavailable", formatRemoteRuntimeCloseMessage(code, reason), { pairingStage: router.pairingStage, closeCode: code }));
      }
    }
    function onMessage(data, isBinary) {
      if (settled) {
        return;
      }
      router.handleFrame(readSealedFrame(data, isBinary));
    }
  });
  const dialed = latchedHostCheck ? attempt(latchedHostCheck) : withRemoteRuntimeFramingFallback(connection.hostPublicKeyB64, {
    attempt,
    signal,
    readStatus: (handshake) => sendRemoteRuntimeRequestOnOwnSocket(connection, "status.get", undefined, timeoutMs, undefined, undefined, signal, clientCapabilities, undefined, undefined, handshake)
  });
  return await dialed.finally(() => releaseRemoteRuntimePreparedRequest(pendingRequest));
}

// ../../../../.local/share/opencode/worktree/herdr-mobile-integration-review/src/shared/remote-runtime/requests/remote-runtime-request-socket.ts
async function sendRemoteRuntimeRequestOnSocket(connection, method, params, timeoutMs, envelope, validateStatus, signal, clientCapabilities = [], requestSelection, prepareRequest, latchedHostCheck, prepareGuard, responseTimeoutMs) {
  const oneLink = latchedHostCheck ? null : remoteRuntimeOneLinkFor(connection);
  if (oneLink) {
    signal?.throwIfAborted();
    return await sendRemoteRuntimeRequestOnOneLink(oneLink, {
      method,
      params,
      timeoutMs,
      envelope,
      validateStatus,
      signal,
      requestSelection,
      prepareRequest,
      prepareGuard,
      responseTimeoutMs
    });
  }
  refuseRelayOnlyHostWithoutLink(connection);
  return await sendRemoteRuntimeRequestOnOwnSocket(connection, method, params, timeoutMs, envelope, validateStatus, signal, clientCapabilities, requestSelection, prepareRequest, latchedHostCheck, prepareGuard, responseTimeoutMs);
}
export {
  sendRemoteRuntimeRequestOnSocket
};
