-- go <direction> [steps] ...   Moves the turtle, for example: go forward 3 left up 2
local a, i = { ... }, 1
if #a == 0 then print("Usage: go forward|back|up|down|left|right [steps] ...") return end
local moves = {
  forward = turtle.forward, fd = turtle.forward, f = turtle.forward,
  back = turtle.back, bk = turtle.back, b = turtle.back,
  up = turtle.up, u = turtle.up, down = turtle.down, dn = turtle.down, d = turtle.down,
  left = turtle.turnLeft, l = turtle.turnLeft, right = turtle.turnRight, r = turtle.turnRight,
}
while i <= #a do
  local f = moves[a[i]:lower()]
  if not f then printError("No such direction: " .. a[i]) return end
  local n = tonumber(a[i + 1])
  i = i + (n and 2 or 1)
  for step = 1, n or 1 do
    local ok, err = f()
    if not ok then printError(err) return end
  end
end
