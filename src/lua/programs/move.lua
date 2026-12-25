-- move <from> <to>   Moves or renames a file. Also known as mv.
local a, b = ...
if not b then print("Usage: move <from> <to>") return end
a, b = shell.resolve(a), shell.resolve(b)
if fs.isDir(b) then b = fs.combine(b, fs.getName(a)) end
fs.move(a, b)
