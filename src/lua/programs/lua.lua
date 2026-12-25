-- lua   An interactive Lua prompt. exit() leaves it.
local run = true
print("Lua prompt. Type exit() to leave.")
while run do
  term.setTextColor(colors.yellow)
  write("lua> ")
  term.setTextColor(colors.white)
  local line = read()
  if line:match("^%s*exit%s*%(?%)?%s*$") then run = false
  elseif line:match("%S") then shell.eval(line) end
end
