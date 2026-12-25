-- stripmine.lua: a main tunnel with side branches, grabbing every ore it touches.
-- Usage: stripmine <branches> <branch length>
-- Tip: run "stairs 45" first to reach the good ores.
local branches = tonumber((...)) or 4
local length = tonumber((select(2, ...))) or 8
local ores = 0

local function isOre(ok, b)
  return ok and b.name:find("_ore") ~= nil
end
local function dig()
  while turtle.detect() do
    if isOre(turtle.inspect()) then ores = ores + 1 end
    if not turtle.dig() then return false end
    sleep(0.2)
  end
  return true
end
local function step()
  if not dig() or not turtle.forward() then return false end
  if isOre(turtle.inspectUp()) then ores = ores + 1 end
  turtle.digUp()
  if isOre(turtle.inspectDown()) then ores = ores + 1 turtle.digDown() end
  return true
end
local function branch()
  local n = 0
  for i = 1, length do if step() then n = n + 1 else break end end
  for i = 1, n do while not turtle.back() do sleep(0.3) end end
end

for b = 1, branches do
  if turtle.getFuelLevel() < length * 4 + 20 then
    shell.run("refuel 8")
  end
  print("Branch " .. b .. " of " .. branches)
  for i = 1, 3 do if not step() then print("Blocked") return end end
  turtle.turnLeft()  branch()
  turtle.turnRight() turtle.turnRight() branch()
  turtle.turnLeft()
end
print("Found " .. ores .. " ore blocks.")
