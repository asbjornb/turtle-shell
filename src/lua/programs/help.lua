-- help [program]   Explains a program.
local name = ...
local function about(p)
  local h = fs.open(p, "r")
  local l = h.readLine() or ""
  h.close()
  return l:match("^%-%-%s*(.*)")
end
if name then
  local p = shell.resolveProgram(name)
  if not p then printError("No program called " .. name) return end
  print(about(p) or "No help for " .. name)
  return
end
term.setTextColor(colors.yellow)
print("Type a program's name, or any Lua:")
term.setTextColor(colors.lime)
print("  turtle.forward()")
term.setTextColor(colors.white)
print("Built-in programs:")
textutils.tabulate(colors.lightGray, shell.programs())
print("help <program> tells you more.")
