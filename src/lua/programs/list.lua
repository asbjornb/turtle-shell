-- list [folder]   Shows the files in a folder.
local dir = shell.resolve(... or "")
if not fs.isDir(dir) then printError("Not a directory") return end
local dirs, files = {}, {}
for _, n in ipairs(fs.list(dir)) do
  if n:sub(1, 1) ~= "." then table.insert(fs.isDir(fs.combine(dir, n)) and dirs or files, n) end
end
textutils.tabulate(colors.lime, dirs, colors.white, files)
