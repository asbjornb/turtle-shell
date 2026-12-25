-- vein.lua: stand next to an ore and this digs out the whole vein,
-- then returns to where it started. A good look at recursion.
local taken = 0

local function isOre(ok, block)
  return ok and block.name:find("_ore") ~= nil
end

local explore
local function tryDir(inspect, dig, go, back)
  if isOre(inspect()) then
    dig()
    if go() then
      taken = taken + 1
      explore()
      while not back() do sleep(0.3) end
    end
  end
end

function explore()
  tryDir(turtle.inspectUp, turtle.digUp, turtle.up, turtle.down)
  tryDir(turtle.inspectDown, turtle.digDown, turtle.down, turtle.up)
  for i = 1, 4 do
    tryDir(turtle.inspect, turtle.dig, turtle.forward, turtle.back)
    turtle.turnRight()
  end
end

explore()
print("Collected " .. taken .. " ore blocks.")
