-- dance   The turtle dances until you stop it.
print("Press Stop when you have seen enough.")
local steps = { turtle.turnLeft, turtle.turnRight, turtle.up, turtle.down }
while true do steps[math.random(#steps)]() end
