-- label [new name]   Shows or changes the turtle's name.
local a = { ... }
if a[1] == "set" then table.remove(a, 1) end
if a[1] and a[1] ~= "get" then os.setComputerLabel(table.concat(a, " ")) end
print("Label: " .. os.getComputerLabel())
