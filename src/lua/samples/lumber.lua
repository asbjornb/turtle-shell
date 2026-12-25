-- lumber.lua: walks forward until it meets a tree, then fells it.
-- Usage: lumber [how far to look]
local range = tonumber((...)) or 16

local function isLog(ok, b) return ok and b.name:find("_log") ~= nil end

for i = 1, range do
  if isLog(turtle.inspect()) then break end
  if turtle.detect() then turtle.dig() end
  if not turtle.forward() then turtle.up() end
  -- follow the ground downhill
  while not turtle.detectDown() do if not turtle.down() then break end end
end

if not isLog(turtle.inspect()) then
  print("No tree found. Point me at one!")
  return
end

turtle.dig()
turtle.forward()
turtle.digDown()
local height = 0
while isLog(turtle.inspectUp()) do
  turtle.digUp()
  turtle.up()
  height = height + 1
end
for i = 1, height do turtle.down() end
print("Timber! " .. height + 1 .. " logs.")
