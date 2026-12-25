-- tower.lua: builds a round tower out of whatever stone it carries.
-- Usage: tower [radius] [height]
local r = tonumber((...)) or 2
local height = tonumber((select(2, ...))) or 6

local good = { "cobble", "stone", "planks", "granite", "diorite", "andesite", "dirt", "deepslate" }
local function pick()
  for s = 1, 16 do
    local it = turtle.getItemDetail(s)
    if it then
      for _, g in ipairs(good) do
        if it.name:find(g) then turtle.select(s) return true end
      end
    end
  end
  return false
end

local x, z, dir = 0, 0, 0
local function turnTo(d)
  if (dir - d) % 4 == 1 then turtle.turnLeft() dir = (dir + 3) % 4 end
  while dir ~= d do turtle.turnRight() dir = (dir + 1) % 4 end
end
local function go(d)
  turnTo(d)
  while not turtle.forward() do turtle.dig() end
  x = x + (d == 1 and 1 or d == 3 and -1 or 0)
  z = z + (d == 0 and 1 or d == 2 and -1 or 0)
end
local function goTo(tx, tz)
  while x < tx do go(1) end
  while x > tx do go(3) end
  while z < tz do go(0) end
  while z > tz do go(2) end
end

for y = 1, height do
  while not turtle.up() do turtle.digUp() end
  local wall = y == height and r + 1 or r  -- a wider crown on top
  for a = -wall, wall do
    local from, to, by = -wall, wall, 1
    if a % 2 ~= 0 then from, to, by = wall, -wall, -1 end
    for b = from, to, by do
      local d = math.sqrt(a * a + b * b)
      if math.abs(d - wall) < 0.5 and not (y == height and (a + b) % 2 ~= 0) then
        if not pick() then print("I need more blocks! Try the Bag tab.") return end
        goTo(a, b)
        turtle.placeDown()
      end
    end
  end
  goTo(0, 0)
end
turnTo(0)
print("Tower finished.")
