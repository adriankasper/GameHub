# 1v1 Factory Warfare – Game Design Document

## 1. Game Overview

A 1v1 multiplayer factory-building and military strategy game.

Each player operates a factory in a protected backline area. They use it to manufacture military vehicles, which they deploy onto a shared battlefield. Players must establish forward positions, gather intelligence, defend their territory and ultimately destroy the enemy HQ.

### Core gameplay loop
1. Build and expand your factory.
2. Produce military vehicles.
3. Deploy vehicles onto the battlefield.
4. Explore the map and discover forward positions.
5. Send supply trucks to construct forward infrastructure.
6. Defend your positions and attack the opponent.
7. Destroy the enemy HQ to win.

### Game specifications
- **Players:** 1v1, or one player against the computer.
- **Match duration:** Approximately 10–20 minutes.
- **Graphics:** 3D.
- **Camera:** Top-down.
- **Movement:** Vehicles move freely across the battlefield, not along fixed lanes.
- **Map:** Randomly generated for every match.
- **Multiplayer:** Both players share the same game state, but have independent fog of war.

---

## 2. Units and Vehicles

All military units are vehicles or aircraft.

### Offensive units

| Unit | Characteristics | Role |
|---|---|---|
| Scout: a jeep with a roof-mounted LMG | Fast movement, low damage | Reconnaissance, harassment and attacking weak targets |
| Tank | Slow movement, heavy damage | Main frontline combat vehicle |
| Artillery | Very slow, extremely long attack range, limited vision | Long-range bombardment and destroying fortified positions |
| Recon plane | Flies over a designated area | Reveals a large area for a while, including vehicles in forests |
| Bomber | Drops bombs all over a designated area, once | Counter to tanks standing close together. Nearly useless against buildings |

### Defensive and support units

| Unit | Characteristics | Role |
|---|---|---|
| Supply truck | Carries resources to forward positions | Constructs and establishes forward infrastructure |
| Radar tower | Large vision radius | Provides battlefield intelligence |

Additional unit types can be introduced later if needed.

---

## 3. Terrain and Environment

The battlefield contains different terrain types that affect vehicle movement, visibility and combat.

### Forest
- Completely conceals units from enemy vision unless an enemy gets extremely close, practically touching distance.
- Forests can only be removed through artillery bombardment.
- Artillery bombardment removes the trees, converting the forest into open field.
- Forest terrain itself remains visible even when units inside it are concealed.
- Trees around vehicles the player can see become see-through, so nothing visible gets lost under them. Unseen enemies leave no trace.
- Radar cannot reveal vehicles hidden inside forests. Recon planes can.

### Open field
- No concealment.
- Units can see and engage enemies normally, provided they are within vision range.

### Roads
- Increase vehicle movement speed.
- Should connect important locations without creating one overwhelmingly advantageous route.

### Lakes
- Ground vehicles cannot enter or cross lakes.
- Lakes create obstacles and force players to consider alternative routes.
- Lakes must never completely block access to the opponent.

---

## 4. Unit Control and Behaviour

Players control individual units or groups through commands rather than direct steering.

### Available commands

- **Move:** Move to a designated location.
- **Attack:** Move toward a designated location and engage enemies along the way.
- **Defend:** Hold a designated location and automatically engage enemies.
- **Retreat:** Withdraw toward a designated safe location.
- **Order queue:** With Shift held, an order is added behind the ones a unit already has, up to 10. Units follow them one after another, and a line on the map shows the whole way. A normal order replaces them all.
- With more orders waiting, a defended place is left once it's clear, and artillery moves on after four shots.
- **Self-destruct:** The selected vehicles blow themselves up, one after another. It makes room when the army is full, has to be confirmed, harms nobody else and pays nothing back.

### Combat behaviour
- Units automatically navigate around obstacles using pathfinding.
- Units automatically attack enemies they can see and reach, depending on their current mode.
- Units cannot shoot enemies they cannot currently see. Artillery is the exception.
- Friendly units should avoid colliding with each other.
- Every unit has:
  - Health
  - Movement speed
  - Vision range
  - Attack range
  - Damage
  - Weapon reload time
- Weapons have reload times.
- Units must face their targets before firing.
- Different vehicles have different strengths and weaknesses.
- Friendly fire is disabled.
- Units continue executing their assigned orders after combat when appropriate.

### Unit modes

**Normal mode**
- Automatically attacks any visible enemy.

**Silent mode**
- Does not automatically attack every visible enemy.
- Only automatically attacks enemies that are currently attacking the unit.
- This allows vehicles to remain concealed in forests without immediately revealing their position by firing.
- A unit can still defend itself when discovered and attacked.

### Artillery behaviour
- Extremely long attack range but very limited vision.
- Can bombard any selected location within its attack range, even if the location is inside the fog of war.
- Does not need to see an enemy to fire.
- Shells have travel time.
- Direct hits damage vehicles and structures.
- Misses and inaccurate shots can still damage nearby objects.
- Artillery can destroy forests, removing trees and converting the terrain into open field.
- Artillery has a long reload time.

### Wreckage
- A vehicle the enemy destroys, planes included, leaves a wreck for 4 minutes. A small bar shows its owner how much of that is left.
- Wrecks can be seen wherever the land is explored, even out of sight. When one disappears, everyone who could see it knows at once.
- Scouts can be ordered to collect wrecks of their own side, never the enemy's. They drive to the chosen wreck or the nearest one, and then on to the next.
- Two wrecks turn a scout into a loaded supply truck. A second bar below its health shows how far it is.
- Vehicles only collect when told to. If several scouts are sent, only as many go as can become trucks.
- Vehicles that destroy themselves leave a wreck for 20 seconds that nobody can collect. Neither can planes that crash into water.

### Returning supplies
- A supply truck can be sent to its own HQ or a finished vehicle depot. The truck is used up and its 100 materials are paid back, even beyond the storage limit.

### Bombers
- The player picks an area, even inside the fog of war. The plane flies one wide loop: out in a curve, once across the area while it spreads its bombs, and back around the other side.
- The area is revealed from the first bomb until a moment after the last, forests included, to show what was hit.
- Several hits are needed to destroy a tank, so a tight group suffers far more than a single tank.
- The flight takes time: moving tanks are only hit by aiming ahead of them, and spreading out is the best defence.
- Turrets and the HQ shoot bombers down.
- The half of the map the target is in decides the way: for a target in the lower half the plane flies out below and returns through the middle, for one in the upper half the other way round. While choosing a target, the whole path is shown.
- Bombs do very little damage to the HQ and to forward positions, and don't clear forests. That stays the artillery's job.

### Repairs
- Vehicles near their own HQ or an own vehicle depot slowly regain health, unless they were hit moments ago.
- A supply truck sent to a damaged forward position of its owner repairs it completely and is used up.

---

## 5. Fog of War and Vision

Each player has independent visibility.

### General rules
- Enemy factories, vehicles and defensive structures are hidden unless discovered.
- Enemy HQ location is always faintly visible as a landmark.
- Previously explored terrain remains visible.
- Enemy units disappear from view when they are no longer within current vision.
- Forward positions out of sight stay the way the player last saw them, until they are seen again. Only the loss of an own position is known at once.
- Units provide vision around themselves.
- Radar towers provide additional vision.
- Recon planes temporarily reveal a designated area.
- Bombers show the bombed area for a few seconds.

### Forest concealment
- Forests conceal vehicles even when the forest itself is visible.
- A patch of trees has to be a little bigger than the vehicle to conceal it. Tanks need more trees than scouts.
- Enemy vehicles inside forests are only detected at extremely close range.
- Radar cannot reveal vehicles hidden inside forests.
- Only very close-range detection and planes can reveal forest-hidden vehicles.
- A player's own vehicles look darker while they are hidden. They return to normal for 3 seconds after firing, and while an enemy vehicle or plane the player has noticed reveals them.
- A plane or vehicle that reveals them unnoticed doesn't change their look, because that would give it away.

### After the match
- The fog is lifted for everyone, so all can see how things stood at the end. Players may look into both factories.

### Artillery exception
- Artillery can bombard locations inside the fog of war.
- Players select a location rather than a visible enemy target.
- The player does not receive information about whether enemies are actually present at the selected location.

---

## 6. Factory and Production

Factory building is one of the main gameplay mechanics.

### Factory area
- Each player has a dedicated factory area in their backline.
- The factory area is separate from the HQ.
- Enemy troops can never attack or enter the factory area.
- Factory areas cannot be seen or tampered with by the enemy.
- Machines can be placed freely on a building grid.
- Machines occupy physical space.
- Players can build multiple production machines.
- Factory space is limited, forcing players to make decisions about their factory layout.

### Factory specializations

Different factories produce different types of vehicles.

**Light vehicle factory**
- Produces scouts.
- Produces supply trucks.

**Heavy vehicle factory**
- Produces tanks.
- Produces artillery.

**Aircraft factory**
- Produces recon planes and bombers.

**Motor pool**
- Makes nothing, but allows 10 more vehicles on the battlefield and 2 more of each kind waiting to be deployed.
- Costs 200, and each further one 100 more. A player can have four. Needs no power.
- Can't be demolished while its army slots are in use.

### Production rules
- Vehicles are produced inside the factory.
- Production speed depends on the number and type of machines.
- More advanced machines and units have higher resource costs.
- Completed vehicles enter a deployment queue.
- Players choose which deployment point to send completed vehicles from.
- Vehicles can be deployed from the main base or constructed vehicle depots.
- Up to 40 vehicles per player can be on the battlefield, and 10 more with every motor pool. Those waiting to be deployed don't count towards that.
- Of each kind only a few can wait to be deployed: 6 scouts, 6 supply trucks, 6 tanks, 4 artillery, 3 recon planes and 3 bombers. Every motor pool adds 2 of each.
- A factory skips vehicles that are fully stocked and makes the next one it has an order for. It only pauses when everything it should make is fully stocked.

### Factory balance
- Players start with limited resources and basic production machines.
- There should be no single universally optimal factory layout.
- Different factory configurations should support different strategies.
- Players should have to balance production capacity, available space and resource consumption.

---

## 7. Supply Trucks and Forward Construction

Supply trucks transport resources from the main factory to forward positions.

### Supply truck behaviour
- Supply trucks transport resources from the main base to forward positions.
- Players designate where trucks should deliver resources: a new truck from the base, or the nearest one that isn't delivering already.
- Supply trucks can be attacked and destroyed by enemy units.
- A truck is considered used and despawns after successfully completing its objective of delivering a load of resources.

### Forward positions

Forward positions are predefined locations on the battlefield.

- They start neutral and undiscovered. An empty one is an abandoned defence with sandbags and crates.
- A player must discover a position before sending a supply truck to it.
- Players can construct infrastructure at these locations by delivering resources.
- Supplies can only be sent once the player has chosen what to build there. After a position is lost, that has to be chosen again.
- Every finished structure also earns its owner materials over time, without needing power.
- Forward positions can be destroyed by enemy attacks.
- When a forward position is destroyed, it becomes neutral again and stops earning materials.
- Either player can subsequently construct infrastructure at that location.

### Construction process
- Each structure has a required resource amount.
- Supply trucks deliver resources to the selected forward position.
- Construction only begins once all required resources have been delivered.
- Construction takes approximately 30 seconds after all resources arrive.
- An unfinished position shows one bar for its construction and one for its health. The opponent only sees its health.
- Until it is finished a position is weak: 80 health, whatever is being built. Four scouts destroy it within the construction time, three are too slow, and a single tank needs a few seconds.

### Neutral turret in the centre

- From the start a neutral turret holds the position in the centre of the map. Otherwise whoever got there first could keep it until the other side has tanks.
- It shoots at vehicles and planes of both sides. Nobody gets vision or income from it, and it doesn't repair itself.
- It can't be damaged during the first 5 minutes. A shield with a countdown shows this on the map, the minimap has a ring around it, and its panel shows the time left. Both players are told when the protection ends.
- With 600 health it is stronger than a normal turret (400). It takes at least three tanks.
- Destroying it leaves a free position, and both players hear about it. It belongs to whoever brings supplies first.
- It is bone white, unlike both teams. Everyone knows from the start that it is there.
- Vehicles drive around its range by themselves, unless they are sent into it or to attack.
- Example: A radio station requires a certain amount of resources. The player must deliver all required resources using supply trucks. Once everything has arrived, construction begins and takes approximately 30 seconds.

### Forward position structures

**Turret emplacement**
- Medium vision radius.
- Automatically attacks enemies within its range.
- Shoots down every enemy plane that comes within its range. Planes come first, and one hit is enough. The plane crashes, explodes and leaves a wreck, but doesn't damage anything.
- Provides defensive protection for the surrounding area.

**Radio station**
- Large vision radius.
- Provides additional battlefield intelligence.

**Vehicle depot**
- Allows vehicles to be deployed closer to the frontline.
- Repairs own vehicles standing nearby.
- Has a small vision radius.

---

## 8. Map Generation

The battlefield is randomly generated for every match.

### Map layout
- Two opposing bases are located on opposite sides of the map.
- Both players have a factory area and an HQ.
- HQs and factory areas remain in fixed, protected locations.
- There are several possible routes between the bases.
- The battlefield contains forests, open fields, roads, lakes and forward positions.
- There are more forward positions near each player's base and fewer toward the centre of the map.
- No hills or elevation mechanics.

### Fairness requirements
- Both players have equal distance to the central battlefield.
- Both players have approximately equal access to forward positions.
- Lakes cannot completely block access to the opponent.
- Forests should create alternative concealed routes.
- Roads should connect important locations without creating an overwhelmingly advantageous route.
- Forward positions should be distributed fairly.

### Random generation
The map generator should create different battlefield layouts while maintaining the fairness requirements above.

Terrain placement should produce meaningful strategic choices rather than random obstacles without purpose.

---

## 9. HQ and Win Condition

Each player has an HQ located in their base area.

- HQ has health and can be attacked by enemy vehicles.
- It shoots at enemies nearby, and brings down planes the way turrets do.
- Destroying the enemy HQ wins the match.
- The factory is completely separate from the HQ.
- Troops can never attack the factory.
- The factory is protected and cannot be destroyed.
- Players must defend their HQ while trying to destroy the opponent's HQ.
- After the match a summary compares both sides' statistics. It can be put aside to look around the battlefield with a free camera.
- Graphs show how the match went for both sides: income, materials in storage, production, army, forward positions and HQ health. Pointing at one shows the same moment in all of them.

---

## 10. Vehicle Deployment

- Vehicles are produced in the factory.
- Completed vehicles enter a deployment queue.
- Players choose which deployment point to send them from.
- Vehicles can be deployed from the main base or constructed vehicle depots.
- Vehicle depots allow players to deploy vehicles closer to the frontline.
- Deployment locations should be visible and selectable through the game interface.

### Rally points
- Light and heavy vehicle factories can have a rally point on the battlefield, marked with a flag only its owner sees. It is set for all factories of a kind at once, or for a single one after selecting it. New factories gather where the others of their kind do.
- Its finished vehicles deploy on their own, from the HQ or the depot nearest to the point. They fight what they meet on the way and hold the place.
- Vehicles from that factory that already wait to be deployed leave as well. With a full army they wait until there is room.
- Supply trucks and planes need a target, so they always wait for the player.

---

## 11. Multiplayer and Synchronization

- The game is strictly 1v1.
- Both players share the same battlefield and game state.
- Both players have independent fog of war.
- Unexplored land lies under thick clouds that hide everything. Explored land out of sight is grey under a thin haze: the terrain shows, but nothing about what is there now.
- Seen from above, clouds never cover land that is in sight.
- Help has a simple fog setting for slower computers: the same rules, drawn flat.
- The browser remembers the settings: sound volume and levels, simple fog, and the settings last used to set up a match.
- Combat must be synchronized between players.
- Vehicle movement must be synchronized.
- Factory production must be synchronized.
- Forward construction must be synchronized.
- Unit commands must be synchronized.
- Each player must only receive information that their own vision allows them to see.

The game should maintain consistent gameplay and combat outcomes for both players.

### Setting up a match
- Before a match the host chooses its settings, alone together with the opponent: materials income, production speed, starting materials, army size and starting vehicles. They count for both sides. The other player waits, and is told about everything that isn't normal once the match starts. A rematch asks again.
- Both sides start with 3 loaded supply trucks and 2 scouts. The host can choose from 0 to 6 scouts, supply trucks, tanks and artillery each. They stand in front of the HQ.
- If the host only watches, the first player chooses.

### Testing mode
- Chosen in the match settings, to try out mechanics and balance. Both players get a menu on the left. Each may only change their own rules while the match runs, and those of a computer opponent, but sees the other player's.
- For each player: infinite materials, fog of war, instant building, army limit, invincible, materials income, production speed, giving or taking any amount of materials, repairing everything, and clearing the dense fog. Switching the fog of war off and on again brings all unexplored land back.
- Vehicles and planes of either side can be placed on the map by both players, buildings on forward positions too, and all of it can be removed.
- Buildings can also be neutral: they belong to nobody, and neutral turrets shoot at both sides like the one in the centre.
- Any building on a forward position can get a shield for 30 seconds, 1 minute, 5 minutes or without an end, and lose it again, the turret in the centre as well. Nothing damages it meanwhile.
- Time can be paused, slowed down and sped up.

### Playing alone
- A lone player chooses an opponent before the match starts: an easy, medium or hard computer, or practice against an empty base.
- The match waits until the choice is made. A rematch asks again.
- The computer follows the same rules as a player: no extra materials, and only what its own side can see.
- The computer uses everything a player can: all vehicles and structures, rally points, repairs, silent scouts, bombarding from afar, recon planes and bombers. It keeps its planes away from turrets it has seen. The two stronger ones also blow up scouts to make room for tanks.
- In testing mode the computer can be switched off and on, and everything below works against it as well.
- The computer plays for income and territory: near positions come before expensive extractors, lost ones are taken again, and it attacks sooner while the enemy holds more. Once the neutral turret can be damaged it sends tanks there with a supply truck ready. The two stronger ones also attack construction sites they see.
- Difficulties differ in how fast the computer decides, how it grows its economy, and when and how strongly it attacks.

---

## 12. Match Duration and Balance

- Target match duration: approximately 10–20 minutes.
- Players start with limited resources and basic production machines.
- Advanced machines and units require more resources.
- Production speed depends on the number and type of machines.
- Factory space is limited to encourage different production strategies.
- Forward positions provide strategic advantages and materials, and encourage players to fight over territory.
- Building only resource extractors should not be the best strategy.
- No single unit or factory layout should be universally optimal.
- Offensive, defensive, reconnaissance and logistical strategies should all be viable.

---

## 13. Important Design Principles

1. **Factory strategy matters:** Players should be able to build different factory layouts that support different military strategies.
2. **Information matters:** Vision, fog of war and forest concealment should create opportunities for reconnaissance and ambushes.
3. **Territory matters:** Forward positions should provide meaningful advantages, including income, and encourage fighting across the battlefield.
4. **Logistics matter:** Supply trucks should be important for establishing and maintaining forward infrastructure.
5. **Every unit has a purpose:** Units should have distinct strengths, weaknesses and tactical uses.
6. **Randomness creates replayability:** Battlefield generation should create different strategic situations in every match.
7. **Fairness is essential:** Random maps must give both players comparable opportunities.
8. **Keep the scope manageable:** Prioritize the core gameplay loop before introducing additional unit types or complicated mechanics.

---

# 14. Resource and Production System

## Economy Overview

The game uses two economic values:

- **Materials:** The primary resource used to construct machines, manufacture vehicles and build forward positions.
- **Power:** An operational requirement generated by power generators and consumed by factory machines.

Materials are stored in the main factory. Power is not stored or transported; it is generated continuously and limits how many machines can operate simultaneously.

The goal is to create an economy where players must balance resource generation, production capacity, power generation and available factory space.

## Material Production

Materials come from two sources: resource extractors inside the factory, and forward positions on the battlefield.

### Resource extractor
- Automatically generates materials over time.
- Occupies factory grid space.
- Requires power to operate.
- Additional extractors increase material income.
- Has a construction cost and takes time to build.
- The first one costs 200 materials, and each further one 200 more than the last: 200, 400, 600. The free starting extractor does not count.
- From the third on, an extractor costs more than fits into the storage a player starts with.
- Demolishing a bought machine refunds the whole price paid for it. For an extractor this also makes the next one cheaper again.

Players can construct multiple extractors to increase their income, but the rising price makes each one a worse investment than the last. After one or two, a forward position pays for itself sooner than another extractor.

### Forward position income
- Every finished structure on a forward position earns 1 material per second, whatever was built there.
- The position in the centre of the map earns 0.5 per second more, so 1.5 in total.
- Needs no power and no factory space.
- Earns nothing while it is waiting for supplies or under construction.
- Stops when the structure is destroyed.

Growing beyond a few extractors should mean taking and holding territory, which the opponent can attack.

Materials accumulate in a shared factory storage.

### Storage
- All materials are stored in the main factory, including those earned by forward positions.
- Machines and vehicles automatically consume materials when construction or production begins.
- Storage has a maximum capacity. Nothing is earned while it is full.
- Players cannot spend materials they do not have.
- Storage capacity can be increased by constructing storage machines.

## Power System

Power is generated by power generators.

### Power generator
- Produces electricity continuously.
- Occupies factory grid space.
- Does not consume materials while operating.
- Can be expanded by constructing additional generators.

### Power consumption
Different machines consume different amounts of power.

- Resource extractors consume power.
- Vehicle factories consume power.
- Other production and processing machines may consume power.
- If total power consumption exceeds available power, some machines must stop operating.

Machines should have clear power requirements so players can plan their factory layouts.

Power generation should be a strategic investment: building more generators provides room for expansion but takes up space that could otherwise be used for production.

## Factory Machines

Players can construct different machines on their factory grid.

### Power generator
- Produces electricity.
- Does not require materials to operate.

### Resource extractor
- Generates materials over time.
- Consumes power.
- Costs more for each one already bought.

### Light vehicle factory
- Produces scouts and supply trucks.
- Consumes power while operating.

### Heavy vehicle factory
- Produces tanks and artillery.
- Consumes more power than a light vehicle factory.

### Aircraft factory
- Produces recon planes and bombers.
- Consumes power.

### Storage facility
- Increases maximum material storage capacity.
- Does not generate materials.

Machines should have different construction costs, grid footprints, power requirements and production capabilities.

## Vehicle Production

Vehicles are manufactured inside their respective factories.

### Production rules
- Each vehicle has a material cost and production time.
- The player selects which vehicle to manufacture.
- Vehicles are ordered in one production list with a row for each vehicle, however many factories there are. The row shows the price, how many are ordered, how far the first one is, and how many are ready to deploy.
- Every order goes to the factory with the least to do. An idle factory takes over orders that another one can't get to, for example without power.
- The list has a lamp for each factory and says what is wrong when one stands still. A click on the lamp selects the factory.
- Factories manufacture vehicles one at a time.
- Multiple factories can manufacture vehicles simultaneously.
- Production pauses if the factory does not have enough materials or power.
- Materials are deducted when production begins.
- Once production finishes, the vehicle enters the deployment queue.
- The vehicle being made appears on the roof of its factory piece by piece, as far as production has come. An idle factory shows its logo.
- Repeat: each vehicle can be made again and again, by every factory that has no other orders. Several repeated kinds take turns, and what is fully stocked is skipped.

Players can take back orders at any time, the last one first. Cancelled production should refund a portion of the materials, depending on how much production has already completed.

## Supply Truck Logistics

Supply trucks transport materials from the main factory to forward positions.

### Rules
- Each supply truck carries a load of materials.
- The player selects a discovered forward position as its destination.
- The truck travels from the main base to the destination.
- Upon arrival, its cargo is added to the forward position's construction resources.
- The truck despawns after successfully delivering its cargo.
- If destroyed before delivery, its cargo is lost.
- Multiple trucks can be sent to the same destination.

### Forward construction example

A radio station requires a certain amount of material.

1. The player sends supply trucks.
2. Each truck delivers its cargo.
3. Once all required materials have arrived, construction begins.
4. Construction takes approximately 30 seconds.
5. The radio station becomes operational.

The player must therefore consider both the material cost and the time required to transport it.

## Factory Strategy and Trade-offs

There should be multiple viable approaches to factory building.

### Economic expansion
- Prioritize resource extractors and storage.
- Generate more materials over time, with rising costs for each further extractor.
- Expand military production later.
- Stronger long-term economy, but weaker early military presence.

### Territorial expansion
- Build few extractors and send supply trucks to forward positions early.
- Earn materials without using power or factory space.
- The income is spread across the battlefield and has to be defended.

### Light vehicle production
- Prioritize light vehicle factories.
- Produce many inexpensive scouts and supply trucks.
- Gain mobility and logistical flexibility.
- Less effective against heavily armored enemies.

### Heavy military production
- Invest in heavy vehicle factories and power generation.
- Produce tanks and artillery.
- Stronger individual vehicles, but expensive and slower production.

### Air reconnaissance
- Invest in aircraft production.
- Produce recon planes to reveal enemy movements and positions.
- Sacrifice some ground vehicle production capacity.

These strategies should have meaningful trade-offs rather than one strategy simply being better than the others.

## Important Economy Rules

- Materials are generated passively by resource extractors and finished forward positions.
- Each further resource extractor costs more than the last.
- Power is generated by power generators.
- Machines occupy limited factory grid space.
- Machines require power to operate. Forward positions do not.
- Materials are consumed by construction and vehicle production.
- Supply trucks consume materials and transport them to forward positions.
- Supply trucks despawn after successful delivery.
- Vehicle production is automatic once queued.
- Vehicles enter a deployment queue when completed.
- Players can deploy vehicles from their main base or constructed vehicle depots.
- Factory production continues while the player is fighting on the battlefield.
- Factory areas are protected and cannot be attacked by the opponent.
- Both players have independent economies and factory layouts.

---

## 15. Balancing Instructions

All numerical game balance values should be determined during development and playtesting rather than treated as fixed design requirements.

This includes:
- Vehicle health, damage, movement speed, vision and attack ranges.
- Weapon reload times and artillery accuracy.
- Resource generation rates of extractors and forward positions.
- Power generation and consumption.
- Machine construction costs and production times, including the price increase per extractor.
- Vehicle costs and production times.
- Supply truck carrying capacity and movement speed.
- Forward structure resource requirements and construction times.
- HQ health.
- Factory grid size and machine footprints.

The game should be balanced around the intended match duration and the goal of supporting multiple viable strategies.

Avoid arbitrary hardcoded values scattered throughout the code. Keep balance values centralized in configurable game data so they can be adjusted easily during playtesting.

## Look of the interface
- The interface looks like field equipment: olive metal, bolts, stencil letters, warning stripes. Yellow means switched on.

## Models and reactions

- Everything on the map shows what it is doing. Wheels, tracks and propellers turn, barrels jump back when they fire, and artillery raises its gun when it stops.
- The HQ has a rotary gun on its roof. It and the turrets point up at planes.
- Below half of its health something smokes, below a quarter it burns.
- A depot opens its door while an own vehicle is close. A construction site's walls grow with its progress.
- In the factory, windows light up, fans turn and robot arms weld while a building works.
- These are only looks. They follow from what a player can already see, so they give nothing away. Positions out of sight stand still.

Models are drawn in `client/vehicles.js`, `client/places.js` and `client/machines.js`.
