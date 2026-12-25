-- cd <folder>   Changes the current folder.
local d = ...
if not d then print("Usage: cd <folder>") return end
local p = shell.resolve(d)
if fs.isDir(p) then shell.setDir(p) else printError("Not a directory") end
