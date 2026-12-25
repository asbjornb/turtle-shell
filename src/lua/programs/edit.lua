-- edit <file>   Opens a file in the editor, creating it when you save.
local f = ...
if not f then print("Usage: edit <file>") return end
local p = shell.resolve(f)
if not fs.exists(p) and not f:find("%.") then p = p .. ".lua" end
if fs.isDir(p) then printError("Cannot edit a folder") return end
shell.openEditor(p)
