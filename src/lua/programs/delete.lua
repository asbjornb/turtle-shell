-- delete <file...>   Deletes files or folders. Also known as rm.
local a = { ... }
if #a == 0 then print("Usage: delete <file>") return end
for _, n in ipairs(a) do
  local found = fs.find(shell.resolve(n))
  if #found == 0 then printError(n .. ": No matching files") end
  for _, p in ipairs(found) do
    local ok, err = pcall(fs.delete, p)
    if not ok then printError(err) end
  end
end
