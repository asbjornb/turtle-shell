-- type <file>   Prints a file. Also known as cat.
local f = ...
if not f then print("Usage: type <file>") return end
local p = shell.resolve(f)
if not fs.exists(p) and fs.exists(p .. ".lua") then p = p .. ".lua" end
local h, err = fs.open(p, "r")
if not h then printError(err) return end
for line in function() return h.readLine() end do print(line) end
h.close()
