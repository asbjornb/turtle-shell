-- copy <from> <to>   Copies a file or folder. Also known as cp.
local a, b = ...
if not b then print("Usage: copy <from> <to>") return end
a, b = shell.resolve(a), shell.resolve(b)
if fs.isDir(b) then b = fs.combine(b, fs.getName(a)) end
fs.copy(a, b)
