-- mkdir <folder>   Creates a folder.
local d = ...
if not d then print("Usage: mkdir <folder>") return end
fs.makeDir(shell.resolve(d))
