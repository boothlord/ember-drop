export const MISSIONS = [
  {
    id: 'valley',
    name: 'Valley Wildfire Containment',
    shortName: 'VALLEY CONTAINMENT',
    objective: 'Put out 4 valley fires & land safely',
    tag: '4 Fires · 180s',
    timeLimit: 180,
    crosswind: 0,
    spreadRate: 0.0045,
    startFuel: 100,
    fires: [
      { x: -195, z: -210, label: 'NORTHWEST RIDGE' },
      { x: 245, z: -175, label: 'EAST TIMBERLINE' },
      { x: -265, z: 110, label: 'WEST PINE BASIN' },
      { x: -15, z: -420, label: 'NORTH SADDLE' },
    ],
    lighting: { sunDir: [0.55, 0.42, -0.72], fogColor: [0.76, 0.72, 0.66], fogDensity: 0.00028, horizonColor: [0.95, 0.72, 0.48], zenithColor: [0.08, 0.24, 0.58] },
  },
  {
    id: 'canyon',
    name: 'Crosswind Canyon Drop',
    shortName: 'CROSSWIND CANYON',
    objective: '3 canyon blazes · crosswind & 65% fuel',
    tag: '3 Fires · Crosswind · 65% Fuel',
    timeLimit: 150,
    crosswind: 6.5,
    spreadRate: 0.0048,
    startFuel: 65,
    fires: [
      { x: -225, z: -185, label: 'CANYON GORGE' },
      { x: 220, z: -265, label: 'EAGLE CREST' },
      { x: -245, z: 155, label: 'RIVER BEND' },
    ],
    lighting: { sunDir: [-0.68, 0.38, 0.52], fogColor: [0.68, 0.74, 0.78], fogDensity: 0.00024, horizonColor: [0.94, 0.74, 0.48], zenithColor: [0.06, 0.21, 0.54] },
  },
  {
    id: 'dusk',
    name: 'Dusk Ridge Emergency',
    shortName: 'DUSK RIDGE EMERGENCY',
    objective: 'Stop fast dusk spread (5 fires) & land',
    tag: '5 Fires · Fast Spread · Dusk',
    timeLimit: 195,
    crosswind: -3.2,
    spreadRate: 0.0068,
    startFuel: 100,
    fires: [
      { x: -200, z: -220, label: 'EMBER CREST' },
      { x: 240, z: -180, label: 'TIMBER PASS' },
      { x: -270, z: 105, label: 'PINE HOLLOW' },
      { x: -10, z: -430, label: 'NORTH SUMMIT' },
      { x: 255, z: 150, label: 'SOUTH SPUR' },
    ],
    lighting: { sunDir: [-0.45, 0.16, -0.88], fogColor: [0.76, 0.54, 0.44], fogDensity: 0.00024, horizonColor: [0.98, 0.52, 0.24], zenithColor: [0.06, 0.14, 0.42] },
  },
];

export const getDefaultMission = () => MISSIONS[0];
export const getMissionById = (id) => MISSIONS.find((m) => m.id === id) || MISSIONS[0];
