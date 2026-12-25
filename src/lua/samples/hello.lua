-- hello.lua: a first program. Tap Run and watch the turtle.
print("Hello! I am " .. os.getComputerLabel())

-- walk in a small square
for side = 1, 4 do
  turtle.forward()
  turtle.forward()
  turtle.turnRight()
end

-- look at the block below
local found, block = turtle.inspectDown()
if found then
  print("I am standing on " .. block.name)
end
print("Fuel left: " .. turtle.getFuelLevel())
