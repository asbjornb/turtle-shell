-- tunnel <length>   Digs a tunnel two blocks high and comes back.
local length = tonumber((...))
if not length or length < 1 then print("Usage: tunnel <length>") return end

local function dig(detect, digIt)
  while detect() do  -- gravel can keep falling
    if not digIt() then return false end
    sleep(0.3)
  end
  return true
end

local done = 0
for i = 1, length do
  if turtle.getFuelLevel() <= i + 1 then printError("Low on fuel, turning back") break end
  if not dig(turtle.detect, turtle.dig) then printError("Hit something unbreakable") break end
  if not turtle.forward() then break end
  dig(turtle.detectUp, turtle.digUp)
  if not turtle.detectDown() then turtle.placeDown() end  -- bridge gaps
  done = i
end
print("Dug " .. done .. " blocks. Returning.")
for i = 1, done do
  while not turtle.back() do sleep(0.5) end
end
