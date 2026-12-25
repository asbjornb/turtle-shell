-- A small CraftOS-like environment. Written for this simulator; the API follows CC: Tweaked's documentation.
local host = _host
_G._host = nil
_HOST = "Turtle Shell 1.0"
_VERSION = "Lua 5.1"

---------------------------------------------------------------- Lua 5.1 compatibility
unpack = table.unpack
loadstring = function(s, name) return load(s, name or "=(load)") end
math.pow = math.pow or function(a, b) return a ^ b end
math.log10 = math.log10 or function(x) return math.log(x, 10) end
math.mod = math.fmod
table.getn = function(t) return #t end
table.maxn = function(t) local m = 0 for k in pairs(t) do if type(k) == "number" and k > m then m = k end end return m end
do
  local getupvalue, upvaluejoin, setupvalue, getinfo = debug.getupvalue, debug.upvaluejoin, debug.setupvalue, debug.getinfo
  local function envIndex(f) local i = 1 while true do local n = getupvalue(f, i) if n == "_ENV" then return i elseif not n then return end i = i + 1 end end
  local function func(f, lvl) if type(f) == "number" then return getinfo((f == 0 and 1 or f) + lvl, "f").func end return f end
  function getfenv(f) f = func(f or 1, 2) local i = envIndex(f) if i then local _, v = getupvalue(f, i) return v end return _G end
  function setfenv(f, t) local fn = func(f, 2) local i = envIndex(fn) if i then upvaluejoin(fn, i, function() return t end, 1) end return fn end
  debug.sethook = nil
end
do
  local function wrap(n) return n % 4294967296 end
  local function op(f) return function(a, b, ...)
    a, b = wrap(math.floor(a)), wrap(math.floor(b or 0))
    local r, p = 0, 1
    for _ = 1, 32 do
      local x, y = a % 2, b % 2
      if f(x, y) then r = r + p end
      a, b, p = (a - x) / 2, (b - y) / 2, p * 2
    end
    return r
  end end
  local band, bor, bxor = op(function(x, y) return x == 1 and y == 1 end), op(function(x, y) return x == 1 or y == 1 end), op(function(x, y) return x ~= y end)
  local function fold(f, start) return function(...) local r = start for _, v in ipairs({ ... }) do r = f(r, v) end return r end end
  local function shr(a, n) if n < 0 then return wrap(wrap(a) * 2 ^ -n) end return math.floor(wrap(a) / 2 ^ n) end
  local function shl(a, n) return shr(a, -n) end
  bit32 = { band = fold(band, 4294967295), bor = fold(bor, 0), bxor = fold(bxor, 0), bnot = function(a) return 4294967295 - wrap(a) end, rshift = shr, lshift = shl, btest = function(...) return bit32.band(...) ~= 0 end }
  bit = { band = band, bor = bor, bxor = bxor, bnot = bit32.bnot, blshift = shl, blogic_rshift = shr, brshift = shr }
end

local function expect(i, v, ...)
  local t = type(v)
  for _, w in ipairs({ ... }) do if t == w then return v end end
  error(("bad argument #%d (expected %s, got %s)"):format(i, table.concat({ ... }, " or "), t == "nil" and "no value" or t), 3)
end
local rawload = load
load = function(chunk, name, mode, env)
  if type(chunk) == "function" then local parts = {} while true do local s = chunk() if not s or s == "" then break end parts[#parts + 1] = s end chunk = table.concat(parts) end
  expect(1, chunk, "string")
  return rawload(chunk, name or "=(load)", "t", env or _G)
end

---------------------------------------------------------------- colours, keys, terminal
colors = { white = 1, orange = 2, magenta = 4, lightBlue = 8, yellow = 16, lime = 32, pink = 64, gray = 128, lightGray = 256, cyan = 512, purple = 1024, blue = 2048, brown = 4096, green = 8192, red = 16384, black = 32768 }
colors.combine = function(...) return bit32.bor(...) end
colors.subtract = function(a, ...) for _, b in ipairs({ ... }) do a = bit32.band(a, bit32.bnot(b)) end return a end
colors.test = function(a, b) return bit32.band(a, b) == b end
colors.toBlit = function(c) return ("%x"):format(math.floor(math.log(c, 2) + 0.5)) end
colours = setmetatable({ grey = 128, lightGrey = 256 }, { __index = colors })
keys = { enter = 257, tab = 258, backspace = 259, delete = 261, right = 262, left = 263, down = 264, up = 265, space = 32, leftCtrl = 341, leftShift = 340 }
for i = 0, 25 do keys[string.char(97 + i)] = 65 + i end
for i, n in ipairs({ "one", "two", "three", "four", "five", "six", "seven", "eight", "nine" }) do keys[n] = 48 + i end
keys.zero = 48
keys.getName = function(c) for k, v in pairs(keys) do if v == c then return k end end end

local native = {}
for _, n in ipairs({ "write", "blit", "clear", "clearLine", "getCursorPos", "setCursorPos", "setCursorBlink", "getCursorBlink", "getSize", "scroll", "setTextColor", "setBackgroundColor", "getTextColor", "getBackgroundColor" }) do native[n] = host[n] end
native.isColor = function() return true end
for _, n in ipairs({ "setTextColor", "setBackgroundColor", "getTextColor", "getBackgroundColor", "isColor" }) do native[(n:gsub("Color", "Colour"))] = native[n] end
local target = native
term = {}
for k in pairs(native) do term[k] = function(...) return target[k](...) end end
term.native = function() return native end
term.current = function() return target end
term.redirect = function(t) expect(1, t, "table") local old = target target = t return old end

function write(text)
  text = tostring(text)
  local w, h = term.getSize()
  local x, y = term.getCursorPos()
  local lines = 0
  local function newline()
    if y + 1 <= h then y = y + 1 else term.scroll(1) end
    x = 1 term.setCursorPos(x, y) lines = lines + 1
  end
  for part, nl in text:gmatch("([^\n]*)(\n?)") do
    for space, word in part:gmatch("([ \t]*)([^ \t]*)") do
      space = space:gsub("\t", "  ")
      if #space > 0 then local n = math.min(#space, math.max(0, w - x + 1)) term.write((" "):rep(n)) x = x + n end
      if #word > 0 then
        if x + #word - 1 > w and x > 1 and #word <= w then newline() end
        while #word > 0 do
          if x > w then newline() end
          local room = w - x + 1
          term.write(word:sub(1, room)) x = x + math.min(#word, room) word = word:sub(room + 1)
        end
      end
    end
    if nl == "\n" then newline() end
  end
  return lines
end
function print(...)
  local n, t = select("#", ...), { ... }
  for i = 1, n do t[i] = tostring(t[i]) end
  write(table.concat(t, "\t", 1, n) .. "\n")
end
function printError(...)
  local old = term.getTextColor()
  term.setTextColor(colors.red) print(...) term.setTextColor(old)
end

---------------------------------------------------------------- events and time
os = {}
os.pullEventRaw = coroutine.yield
function os.pullEvent(filter)
  local e = table.pack(coroutine.yield(filter))
  if e[1] == "terminate" then error("Terminated", 0) end
  return table.unpack(e, 1, e.n)
end
os.queueEvent = host.queue
os.startTimer = host.startTimer
os.cancelTimer = host.cancelTimer
os.clock = host.clock
os.epoch = function(kind) if kind == "ingame" then return math.floor(host.now() * 72000) end return host.epoch() end
os.time = function(kind) if kind == "utc" or kind == "local" then return (host.epoch() / 3600000) % 24 end return (host.now() / 50 + 8) % 24 end
os.day = function() return math.floor((host.now() / 50 + 8) / 24) + 1 end
os.date = function() return "Day " .. os.day() .. " " .. textutils.formatTime(os.time()) end
function os.setAlarm(t) return os.startTimer(((t - os.time()) % 24) * 50) end
function os.sleep(t)
  local id = os.startTimer(t or 0)
  repeat local _, i = os.pullEvent("timer") until i == id
end
sleep = os.sleep
os.getComputerID = host.id os.computerID = host.id
os.getComputerLabel = host.getLabel os.computerLabel = host.getLabel
os.setComputerLabel = host.setLabel
os.version = function() return "TurtleOS 1.9" end
os.reboot = function() host.power("reboot") while true do coroutine.yield() end end
os.shutdown = function() host.power("off") while true do coroutine.yield() end end
os.exit = nil

---------------------------------------------------------------- files
fs = {}
for _, n in ipairs({ "exists", "isDir", "list", "makeDir", "delete", "copy", "move", "combine", "isReadOnly" }) do fs[n] = host[n] end
fs.getName = function(p) p = fs.combine(p) return p:match("([^/]+)$") or "root" end
fs.getDir = function(p) p = fs.combine(p) if p == "" then return ".." end return p:match("^(.*)/[^/]*$") or "" end
fs.getSize = function(p) if fs.isDir(p) then return 0 end return #host.read(p) end
fs.getFreeSpace = function() return 1000000 - host.used() end
fs.getCapacity = function() return 1000000 end
fs.getDrive = function(p) return fs.isReadOnly(p) and "rom" or "hdd" end
fs.attributes = function(p) return { size = fs.getSize(p), isDir = fs.isDir(p), isReadOnly = fs.isReadOnly(p), created = 0, modified = 0 } end
function fs.find(pat)
  local out, parts = {}, {}
  for s in fs.combine(pat):gmatch("[^/]+") do parts[#parts + 1] = "^" .. s:gsub("[%^%$%(%)%%%.%[%]%+%-]", "%%%0"):gsub("%*", ".*"):gsub("%?", ".") .. "$" end
  local function walk(dir, i)
    if not fs.isDir(dir) then return end
    for _, n in ipairs(fs.list(dir)) do if n:match(parts[i]) then local p = fs.combine(dir, n) if i == #parts then out[#out + 1] = p else walk(p, i + 1) end end end
  end
  if #parts > 0 then walk("", 1) end
  return out
end
function fs.open(path, mode)
  expect(1, path, "string") expect(2, mode, "string")
  local m, open = mode:sub(1, 1), true
  local function check() if not open then error("attempt to use a closed file", 3) end end
  if m == "r" then
    if not fs.exists(path) or fs.isDir(path) then return nil, "/" .. fs.combine(path) .. ": No such file" end
    local data, pos = host.read(path), 1
    local h = {}
    function h.readLine(keep) check() if pos > #data then return nil end local e = data:find("\n", pos, true) local s if e then s = data:sub(pos, keep and e or e - 1) pos = e + 1 else s = data:sub(pos) pos = #data + 1 end return s end
    function h.readAll() check() if pos > #data then return pos == 1 and "" or nil end local s = data:sub(pos) pos = #data + 1 return s end
    function h.read(n) check() if pos > #data then return nil end local s = data:sub(pos, pos + (n or 1) - 1) pos = pos + #s return s end
    function h.close() check() open = false end
    return h
  elseif m == "w" or m == "a" then
    local buf = { m == "a" and fs.exists(path) and host.read(path) or "" }
    local ok, err = pcall(host.save, path, buf[1])
    if not ok then return nil, err end
    local h = {}
    function h.write(s) check() buf[#buf + 1] = tostring(s) end
    function h.writeLine(s) check() buf[#buf + 1] = tostring(s) .. "\n" end
    function h.flush() check() buf = { table.concat(buf) } host.save(path, buf[1]) end
    function h.close() h.flush() open = false end
    return h
  end
  error("Unsupported mode", 2)
end
io = {}
io.write = function(...) for _, v in ipairs({ ... }) do write(v) end end
io.read = function() return read() end
function io.open(path, mode)
  local h, err = fs.open(path, mode or "r")
  if not h then return nil, err end
  local f = {}
  function f:read(what) what = tostring(what or "l"):gsub("%*", ""):sub(1, 1) if what == "a" then return h.readAll() or "" elseif what == "n" then return tonumber(h.readLine()) end return h.readLine() end
  function f:lines() return function() return h.readLine() end end
  function f:write(...) for _, v in ipairs({ ... }) do h.write(v) end return self end
  function f:close() h.close() return true end
  function f:flush() h.flush() end
  return f
end
function io.lines(path) local f, err = io.open(path) if not f then error(err, 2) end return f:lines() end

function read(mask, history, complete, default)
  host.reading(true, mask, default)
  local ok, line = pcall(function() local _, l = os.pullEvent("host_line") return l end)
  host.reading(false)
  if not ok then print() error(line, 0) end
  if mask then term.write((mask:sub(1, 1)):rep(#line)) print() else print(line) end
  return line
end

---------------------------------------------------------------- textutils and friends
textutils = {}
local function serial(v, ind, seen, compact)
  local t = type(v)
  if t == "string" then return (("%q"):format(v):gsub("\\\n", "\\n")) end
  if t == "number" or t == "boolean" or t == "nil" then return tostring(v) end
  if t ~= "table" then error("Cannot serialize type " .. t, 0) end
  if seen[v] then error("Cannot serialize table with recursive entries", 0) end
  if next(v) == nil then return "{}" end
  seen[v] = true
  local out, n = {}, 0
  local nl, pad, sp = compact and "" or "\n", compact and "" or ind .. "  ", compact and "" or " "
  for i, x in ipairs(v) do out[#out + 1] = pad .. serial(x, pad, seen, compact) .. "," .. nl n = i end
  local ks = {}
  for k in pairs(v) do if not (type(k) == "number" and k >= 1 and k <= n and k % 1 == 0) then ks[#ks + 1] = k end end
  table.sort(ks, function(a, b) return tostring(a) < tostring(b) end)
  for _, k in ipairs(ks) do
    local name = type(k) == "string" and k:match("^[%a_][%w_]*$") and k or "[" .. sp .. serial(k, pad, seen, compact) .. sp .. "]"
    out[#out + 1] = pad .. name .. sp .. "=" .. sp .. serial(v[k], pad, seen, compact) .. "," .. nl
  end
  seen[v] = nil
  return "{" .. nl .. table.concat(out) .. (compact and "" or ind) .. "}"
end
function textutils.serialize(v, opts) return serial(v, "", {}, opts and opts.compact) end
function textutils.unserialize(s) local f = rawload("return " .. s, "=unserialize", "t", {}) if f then local ok, r = pcall(f) if ok then return r end end end
textutils.serialise, textutils.unserialise = textutils.serialize, textutils.unserialize
textutils.empty_json_array = setmetatable({}, { __name = "json_array" })
function textutils.serializeJSON(v)
  local t = type(v)
  if t == "string" then return '"' .. v:gsub('[%c"\\]', function(c) return ({ ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\t"] = "\\t", ["\r"] = "\\r" })[c] or ("\\u%04x"):format(c:byte()) end) .. '"' end
  if t == "number" or t == "boolean" then return tostring(v) end
  if v == nil then return "null" end
  if t ~= "table" then error("Cannot serialize type " .. t, 0) end
  local out = {}
  if #v > 0 or v == textutils.empty_json_array then for i, x in ipairs(v) do out[i] = textutils.serializeJSON(x) end return "[" .. table.concat(out, ",") .. "]" end
  for k, x in pairs(v) do out[#out + 1] = textutils.serializeJSON(tostring(k)) .. ":" .. textutils.serializeJSON(x) end
  return "{" .. table.concat(out, ",") .. "}"
end
function textutils.unserializeJSON(s)
  local i = 1
  local function ws() i = s:find("%S", i) or #s + 1 end
  local val
  local function str()
    i = i + 1 local out = {}
    while true do
      local c = s:sub(i, i)
      if c == "" then error("unterminated string", 0) elseif c == '"' then i = i + 1 return table.concat(out)
      elseif c == "\\" then
        local e = s:sub(i + 1, i + 1)
        if e == "u" then out[#out + 1] = utf8.char(tonumber(s:sub(i + 2, i + 5), 16)) i = i + 6
        else out[#out + 1] = ({ n = "\n", t = "\t", r = "\r", b = "\b", f = "\f" })[e] or e i = i + 2 end
      else out[#out + 1] = c i = i + 1 end
    end
  end
  function val()
    ws() local c = s:sub(i, i)
    if c == "{" then local t = {} i = i + 1 ws() if s:sub(i, i) == "}" then i = i + 1 return t end
      while true do ws() local k = str() ws() if s:sub(i, i) ~= ":" then error("expected ':'", 0) end i = i + 1 t[k] = val() ws() local d = s:sub(i, i) i = i + 1 if d == "}" then return t elseif d ~= "," then error("expected ',' or '}'", 0) end end
    elseif c == "[" then local t = {} i = i + 1 ws() if s:sub(i, i) == "]" then i = i + 1 return t end
      while true do t[#t + 1] = val() ws() local d = s:sub(i, i) i = i + 1 if d == "]" then return t elseif d ~= "," then error("expected ',' or ']'", 0) end end
    elseif c == '"' then return str() end
    local w = s:match("^[%w%.%+%-]+", i) if not w then error("unexpected character", 0) end i = i + #w
    if w == "true" then return true elseif w == "false" then return false elseif w == "null" then return nil end
    return tonumber(w) or error("bad value " .. w, 0)
  end
  local ok, r = pcall(val) if ok then return r end return nil, r
end
textutils.serialiseJSON, textutils.unserialiseJSON = textutils.serializeJSON, textutils.unserializeJSON
function textutils.formatTime(t, h24) local h, m = math.floor(t), math.floor((t % 1) * 60) if h24 then return ("%d:%02d"):format(h, m) end return ("%d:%02d %s"):format((h - 1) % 12 + 1, m, h >= 12 and "PM" or "AM") end
function textutils.slowWrite(s, rate) s = tostring(s) for i = 1, #s do sleep(1 / (rate or 20)) write(s:sub(i, i)) end end
function textutils.slowPrint(s, rate) textutils.slowWrite(s, rate) print() end
function textutils.pagedPrint(s) return print(s) end
function textutils.urlEncode(s) return (s:gsub("[^%w%-_%.]", function(c) return c == " " and "+" or ("%%%02X"):format(c:byte()) end)) end
function textutils.tabulate(...)
  local rows, w = { ... }, term.getSize()
  local max = 1
  for _, r in ipairs(rows) do if type(r) == "table" then for _, s in ipairs(r) do max = math.max(max, #tostring(s) + 2) end end end
  local per = math.max(1, math.floor(w / max))
  for _, r in ipairs(rows) do
    if type(r) == "number" then term.setTextColor(r) else
      for i = 1, #r, per do local line = "" for j = i, math.min(#r, i + per - 1) do local s = tostring(r[j]) line = line .. s .. (" "):rep(max - #s) end print((line:gsub("%s+$", ""))) end
    end
  end
end
textutils.pagedTabulate = textutils.tabulate

parallel = {}
local function runAll(limit, ...)
  local fns, cos, filters = { ... }, {}, {}
  if #fns == 0 then return 0 end
  for i, f in ipairs(fns) do expect(i, f, "function") cos[i] = coroutine.create(f) end
  local alive, e = #cos, { n = 0 }
  while true do
    for i = 1, #cos do
      local c = cos[i]
      if c and (filters[i] == nil or filters[i] == e[1] or e[1] == "terminate") then
        local ok, r = coroutine.resume(c, table.unpack(e, 1, e.n))
        if not ok then error(r, 0) end
        filters[i] = r
        if coroutine.status(c) == "dead" then cos[i] = false alive = alive - 1 if alive <= limit then return i end end
      end
    end
    e = table.pack(os.pullEventRaw())
  end
end
function parallel.waitForAny(...) return runAll(select("#", ...) - 1, ...) end
function parallel.waitForAll(...) runAll(0, ...) end

vector = {}
local V = {}
V.__index = V
function vector.new(x, y, z) return setmetatable({ x = tonumber(x) or 0, y = tonumber(y) or 0, z = tonumber(z) or 0 }, V) end
function V.add(a, b) return vector.new(a.x + b.x, a.y + b.y, a.z + b.z) end
function V.sub(a, b) return vector.new(a.x - b.x, a.y - b.y, a.z - b.z) end
function V.mul(a, m) return vector.new(a.x * m, a.y * m, a.z * m) end
function V.dot(a, b) return a.x * b.x + a.y * b.y + a.z * b.z end
function V.cross(a, b) return vector.new(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x) end
function V.length(a) return math.sqrt(a:dot(a)) end
function V.normalize(a) return a:mul(1 / a:length()) end
function V.round(a) return vector.new(math.floor(a.x + 0.5), math.floor(a.y + 0.5), math.floor(a.z + 0.5)) end
function V.tostring(a) return a.x .. "," .. a.y .. "," .. a.z end
V.__add, V.__sub, V.__mul, V.__tostring = V.add, V.sub, V.mul, V.tostring
V.__unm = function(a) return a:mul(-1) end
V.__eq = function(a, b) return a.x == b.x and a.y == b.y and a.z == b.z end

settings = {}
local set = fs.exists(".settings") and textutils.unserialize(host.read(".settings")) or {}
function settings.get(k, d) if set[k] == nil then return d end return set[k] end
function settings.set(k, v) set[k] = v end
function settings.unset(k) set[k] = nil end
function settings.save(p) host.save(p or ".settings", textutils.serialize(set)) return true end
function settings.load() return true end
function settings.define() end
function settings.getNames() local o = {} for k in pairs(set) do o[#o + 1] = k end table.sort(o) return o end

---------------------------------------------------------------- turtle
turtle = {}
local function act(op, dir, arg)
  local id = host.act(op, dir, arg)
  while true do
    local _, i, ok, err = os.pullEvent("turtle_response")
    if i == id then if ok then return true end return false, err end
  end
end
for _, d in ipairs({ "forward", "back", "up", "down" }) do turtle[d] = function() return act("move", d) end end
turtle.turnLeft = function() return act("turnLeft") end
turtle.turnRight = function() return act("turnRight") end
local function dirs(name, f) turtle[name] = f("forward") turtle[name .. "Up"] = f("up") turtle[name .. "Down"] = f("down") end
dirs("dig", function(d) return function() return act("dig", d) end end)
dirs("attack", function(d) return function() return act("attack", d) end end)
dirs("place", function(d) return function() return act("place", d) end end)
dirs("drop", function(d) return function(n) if n ~= nil then expect(1, n, "number") end return act("drop", d, n) end end)
dirs("suck", function(d) return function(n) if n ~= nil then expect(1, n, "number") end return act("suck", d, n) end end)
dirs("detect", function(d) return function() return host.detect(d) end end)
dirs("compare", function(d) return function() return host.compare(d) end end)
dirs("inspect", function(d) return function() return host.inspect(d) end end)
turtle.refuel = function(n) if n ~= nil then expect(1, n, "number") end return act("refuel", nil, n) end
for _, n in ipairs({ "select", "getSelectedSlot", "getItemCount", "getItemSpace", "getItemDetail", "compareTo", "transferTo", "getFuelLevel" }) do turtle[n] = host[n] end
turtle.getFuelLimit = function() return 100000 end
turtle.equipLeft = function() return false, "Upgrades are fixed on this turtle" end
turtle.equipRight = turtle.equipLeft

peripheral = {}
local function side(s) return host.chestAt(s) and "minecraft:chest" or (s == "left" and "modem") or nil end
local sides = { "top", "bottom", "left", "right", "front", "back" }
local methods = {
  ["minecraft:chest"] = { size = function() return 27 end, list = function(s) return host.chestList(s) end, getItemDetail = function(s, i) return host.chestList(s)[i] end },
  modem = { isWireless = function() return true end, open = function() end, close = function() end, closeAll = function() end, isOpen = function() return true end, transmit = function() end },
}
redstone = { getSides = function() return sides end, getInput = function() return false end, setOutput = function() end, getOutput = function() return false end, getAnalogInput = function() return 0 end, setAnalogOutput = function() end }
rs = redstone
peripheral.getType = function(s) if type(s) == "table" then return s.__type end return side(s) end
peripheral.isPresent = function(s) return side(s) ~= nil end
peripheral.hasType = function(s, t) local k = peripheral.getType(s) return k == t or (t == "inventory" and k == "minecraft:chest") end
peripheral.getNames = function() local o = {} for _, s in ipairs(sides) do if side(s) then o[#o + 1] = s end end return o end
peripheral.getMethods = function(s) local t = side(s) if not t then return end local o = {} for k in pairs(methods[t]) do o[#o + 1] = k end return o end
peripheral.call = function(s, m, ...) local t = side(s) if not t then error("No peripheral attached", 2) end local f = methods[t][m] or error("No such method " .. tostring(m), 2) return f(s, ...) end
peripheral.wrap = function(s) local t = side(s) if not t then return nil end local o = {} for k in pairs(methods[t]) do o[k] = function(...) return peripheral.call(s, k, ...) end end return setmetatable(o, { __index = { __type = t, __name = s } }) end
peripheral.getName = function(p) return p.__name end
peripheral.find = function(kind) local o = {} for _, s in ipairs(sides) do if side(s) and peripheral.hasType(s, kind) then o[#o + 1] = peripheral.wrap(s) end end return table.unpack(o) end

rednet = { CHANNEL_BROADCAST = 65535 }
rednet.open = function() end rednet.close = function() end rednet.isOpen = function() return true end rednet.host = function() end rednet.unhost = function() end
rednet.send = function(to, msg, proto) return host.radio(to, msg, proto) end
rednet.broadcast = function(msg, proto) host.radio(nil, msg, proto) end
function rednet.receive(proto, timeout)
  if type(proto) == "number" then proto, timeout = nil, proto end
  local timer = timeout and os.startTimer(timeout)
  while true do
    local e, a, b, c = os.pullEvent()
    if e == "rednet_message" and (proto == nil or c == proto) then return a, b, c end
    if e == "timer" and a == timer then return nil end
  end
end
gps = { CHANNEL_GPS = 65534, locate = function() return host.position() end }
help = { path = function() return "/rom/help" end }

---------------------------------------------------------------- shell
local dir, stack = "", {}
local aliases = { ls = "list", dir = "list", cp = "copy", mv = "move", rename = "move", rm = "delete", cat = "type", clr = "clear", sh = "shell", ["?"] = "help", man = "help" }
shell = {}
shell.dir = function() return dir end
shell.setDir = function(d) if not fs.isDir(d) then error("Not a directory", 2) end dir = fs.combine(d) end
shell.path = function() return ".:/rom/programs" end
shell.setPath = function() end
shell.resolve = function(p) if p:sub(1, 1) == "/" then return fs.combine(p) end return fs.combine(dir, p) end
shell.aliases = function() return aliases end
shell.setAlias = function(a, p) aliases[a] = p end
shell.clearAlias = function(a) aliases[a] = nil end
shell.getRunningProgram = function() return stack[#stack] end
shell.exit = function() end
shell.openEditor = host.openEditor
shell.openTab = function() return nil end
shell.complete = function() return {} end
shell.setCompletionFunction = function() end
function shell.resolveProgram(name)
  name = aliases[name] or name
  local tries = { shell.resolve(name), shell.resolve(name .. ".lua") }
  if name:sub(1, 1) ~= "/" then tries[3] = "rom/programs/" .. name .. ".lua" tries[4] = "rom/programs/" .. name end
  for _, p in ipairs(tries) do if not p:find("^%.%.") and fs.exists(p) and not fs.isDir(p) then return p end end
end
function shell.programs() local o = {} for _, n in ipairs(fs.list("/rom/programs")) do o[#o + 1] = (n:gsub("%.lua$", "")) end return o end

local function makeEnv(path)
  local env = { shell = shell }
  local loaded = {}
  for _, n in ipairs({ "string", "table", "math", "coroutine", "turtle", "fs", "os", "textutils", "colors", "vector", "parallel" }) do loaded[n] = _G[n] end
  env._ENV = nil
  env.package = { loaded = loaded, path = "?;?.lua;?/init.lua;/rom/modules/?.lua", preload = {} }
  function env.require(name)
    if loaded[name] ~= nil then return loaded[name] end
    if env.package.preload[name] then loaded[name] = env.package.preload[name](name) or true return loaded[name] end
    local rel, tried = name:gsub("%.", "/"), {}
    for pat in env.package.path:gmatch("[^;]+") do
      local p = pat:gsub("%?", (rel:gsub("%%", "%%%%")))
      p = p:sub(1, 1) == "/" and fs.combine(p) or fs.combine(fs.getDir(path), p)
      if fs.exists(p) and not fs.isDir(p) then
        local f, err = rawload(host.read(p), "@" .. p, "t", env)
        if not f then error(err, 0) end
        local r = f(name, p) if r == nil then r = true end
        loaded[name] = r return r
      end
      tried[#tried + 1] = "  no file '" .. p .. "'"
    end
    error("module '" .. name .. "' not found:\n" .. table.concat(tried, "\n"), 2)
  end
  return setmetatable(env, { __index = _G })
end
function os.run(env, path, ...)
  local f, err = rawload(host.read(path), "@" .. fs.combine(path), "t", setmetatable(env, getmetatable(env) or { __index = _G }))
  if not f then printError(err) return false, err end
  local r = table.pack(pcall(f, ...))
  if not r[1] then if r[2] ~= nil and r[2] ~= "" then printError(tostring(r[2])) end return false, tostring(r[2]) end
  return true
end
loadfile = function(path, mode, env) if type(mode) == "table" then env = mode end if not fs.exists(path) then return nil, "File not found" end return rawload(host.read(path), "@" .. fs.combine(path), "t", env or _G) end
dofile = function(path) local f, err = loadfile(path) if not f then error(err, 2) end return f() end
function os.loadAPI(path)
  local p = fs.exists(path) and path or path .. ".lua"
  local env = setmetatable({}, { __index = _G })
  local f, err = loadfile(p, "t", env)
  if not f then printError(err) return false end
  local ok, e = pcall(f) if not ok then printError(e) return false end
  local api = {} for k, v in pairs(env) do api[k] = v end
  _G[(fs.getName(p):gsub("%.lua$", ""))] = api
  return true
end
os.unloadAPI = function(n) _G[n] = nil end

local function tokens(line)
  local out, quoted = {}, false
  for part in (line .. '"'):gmatch('(.-)"') do
    if quoted then out[#out + 1] = part else for w in part:gmatch("%S+") do out[#out + 1] = w end end
    quoted = not quoted
  end
  return out
end
function shell.execute(name, ...)
  local path = shell.resolveProgram(name)
  if not path then printError("No such program: " .. tostring(name)) return false end
  local env = makeEnv(path)
  env.arg = { [0] = name, ... }
  stack[#stack + 1] = path
  local quiet = path:sub(1, 4) == "rom/"
  host.begin(path)
  local ok, err = os.run(env, path, ...)
  stack[#stack] = nil
  host.finish(path, ok, err)
  return ok
end
function shell.run(...)
  local t = tokens(table.concat({ ... }, " "))
  if not t[1] then return false end
  return shell.execute(table.unpack(t))
end

local replEnv
local function show(v) if type(v) == "table" then local ok, s = pcall(textutils.serialize, v) return ok and s or tostring(v) end return tostring(v) end
function shell.eval(line)
  replEnv = replEnv or makeEnv("lua")
  local f = rawload("return " .. line, "=lua", "t", replEnv)
  local err
  if not f then f, err = rawload(line, "=lua", "t", replEnv) end
  if not f then printError(err) return false end
  host.begin("lua")
  local r = table.pack(pcall(f))
  host.finish("lua", r[1], not r[1] and tostring(r[2]) or nil)
  if not r[1] then printError(tostring(r[2])) return false end
  for i = 2, r.n do if r.n > 2 and r[i] == nil then else term.setTextColor(r[i] == false and colors.orange or colors.lime) print(show(r[i])) end end
  term.setTextColor(colors.white)
  return true
end

---------------------------------------------------------------- boot
term.setTextColor(colors.yellow) print(os.version()) term.setTextColor(colors.lightGray)
print(host.isNew() and "New here? Tap hello below.\nOr type help, or any Lua such as\nturtle.forward()" or "Type help for a list of programs.") term.setTextColor(colors.white)
for _, s in ipairs({ "startup.lua", "startup" }) do if fs.exists(s) and not fs.isDir(s) then shell.run("/" .. s) break end end
while true do
  target = native
  term.setBackgroundColor(colors.black)
  term.setTextColor(colors.yellow)
  local x = term.getCursorPos() if x > 1 then print() end
  write((dir == "" and "" or dir) .. "> ")
  term.setTextColor(colors.white)
  host.reading(true, nil, "shell")
  local e, line
  repeat e, line = coroutine.yield() until e == "host_line"
  host.reading(false)
  print(line)
  local first = tokens(line)[1]
  if first then
    if not shell.resolveProgram(first) and line:find("[%(=]") then shell.eval(line) else shell.run(line) end
  end
end
