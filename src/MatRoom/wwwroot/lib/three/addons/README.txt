three.js 0.187.0 add-ons (MIT), copied from the npm package "three" (examples/jsm): controls/OrbitControls.js, environments/RoomEnvironment.js, geometries/RoundedBoxGeometry.js.
The only change: `from 'three'` is rewritten to `from '/lib/three/three.module.js'` (no import map: the CSP forbids inline scripts). Do not edit otherwise.
