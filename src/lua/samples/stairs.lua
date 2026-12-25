-- stairs.lua: digs a staircase down into the ground.
-- Usage: stairs <steps>
local steps = tonumber((...)) or 12

local function digForward()
  while turtle.detect() do  -- sand and gravel may fall in
    if not turtle.dig() then error("Something is in the way", 0) end
    sleep(0.2)
  end
end

for i = 1, steps do
  digForward()
  if not turtle.forward() then break end
  turtle.digUp()  -- head room
  turtle.digDown()
  if not turtle.down() then break end
end

local _, y = gps.locate()
print("Stopped at height y=" .. y)
