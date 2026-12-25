-- inv   Lists what the turtle is carrying.
local any = false
for s = 1, 16 do
  local it = turtle.getItemDetail(s)
  if it then
    any = true
    print(("%2d  %3d x %s"):format(s, it.count, it.name:gsub("^minecraft:", "")))
  end
end
if not any then print("The inventory is empty.") end
print("Fuel: " .. turtle.getFuelLevel())
