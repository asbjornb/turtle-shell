-- refuel [amount|all]   Burns fuel from the inventory.
local want = ...
local left = want == "all" and math.huge or tonumber(want or 1)
if not left then print("Usage: refuel [amount|all]") return end
local before, old = turtle.getFuelLevel(), turtle.getSelectedSlot()
for s = 1, 16 do
  if left <= 0 then break end
  if turtle.getItemCount(s) > 0 then
    turtle.select(s)
    if turtle.refuel(0) then
      local n = math.min(left, turtle.getItemCount(s))
      turtle.refuel(n)
      left = left - n
    end
  end
end
turtle.select(old)
if turtle.getFuelLevel() == before then printError("No fuel found in the inventory") end
print("Fuel level is " .. turtle.getFuelLevel())
