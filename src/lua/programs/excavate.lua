-- excavate <size> [depth]   Digs a square pit, returning to unload.
local size, maxDepth = tonumber((...)), tonumber((select(2, ...))) or 999
if not size or size < 1 then
  print("Usage: excavate <size> [depth]")
  print("Put a chest behind the turtle to collect the loot.")
  return
end

-- position relative to the start; dir 0 is the way we face now
local x, z, depth, dir = 0, 0, 0, 0
local DX, DZ = { [0] = 0, 1, 0, -1 }, { [0] = 1, 0, -1, 0 }
local mined = 0

local function right() turtle.turnRight() dir = (dir + 1) % 4 end
local function left() turtle.turnLeft() dir = (dir + 3) % 4 end
local function face(d)
  if (dir + 3) % 4 == d then left() end
  while dir ~= d do right() end
end
local function forward()
  while not turtle.forward() do
    if turtle.detect() then
      if not turtle.dig() then return false end
      mined = mined + 1
    else sleep(0.3) end
    if turtle.getFuelLevel() == 0 then return false end
  end
  x, z = x + DX[dir], z + DZ[dir]
  return true
end
local function down()
  while not turtle.down() do
    if turtle.detectDown() then
      if not turtle.digDown() then return false end
      mined = mined + 1
    else return false end
  end
  depth = depth + 1
  return true
end
local function goHome()
  while depth > 0 do if turtle.up() then depth = depth - 1 elseif not turtle.digUp() then sleep(0.3) end end
  if x > 0 then face(3) while x > 0 do forward() end end
  if z > 0 then face(2) while z > 0 do forward() end end
  face(2)
end
local function unload()
  for s = 1, 16 do
    turtle.select(s)
    if turtle.getItemCount() > 0 and not turtle.refuel(0) then turtle.drop() end
  end
  turtle.select(1)
end
local function full() return turtle.getItemCount(16) > 0 end
local function needFuel() return turtle.getFuelLevel() <= x + z + depth + size + 4 end
local function topUp()
  for s = 1, 16 do
    if not needFuel() then return true end
    turtle.select(s)
    while turtle.refuel(1) do if not needFuel() then turtle.select(1) return true end end
  end
  turtle.select(1)
  return not needFuel()
end
-- drops off the loot, then returns to where digging stopped
local function trip()
  local tx, tz, td, tdir = x, z, depth, dir
  print("Unloading at depth " .. depth)
  goHome() unload()
  face(1) while x < tx do forward() end
  face(0) while z < tz do forward() end
  while depth < td do if not down() then sleep(0.3) end end
  face(tdir)
end

print("Excavating " .. size .. "x" .. size .. "...")
local ok = true
while ok and depth < maxDepth do
  if needFuel() and not topUp() then printError("Out of fuel, coming back up") break end
  if not down() then break end
  local flip = x > 0  -- sweep back the way we came
  for col = 1, size do
    for _ = 1, size - 1 do
      face(z == 0 and 0 or (z == size - 1 and 2 or dir))
      if not forward() then ok = false break end
      if full() then trip() end
      if needFuel() and not topUp() then ok = false break end
    end
    if not ok then break end
    if col < size then
      face(flip and 3 or 1)
      if not forward() then ok = false break end
      face(z == 0 and 0 or 2)
    end
  end
end
print("Returning to the surface...")
goHome() unload() face(0)
print("Done. Mined " .. mined .. " blocks.")
