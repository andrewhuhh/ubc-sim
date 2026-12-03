[out:json][timeout:120];
(
  way["landuse"="residential"]({{bbox}});
  relation["landuse"="residential"]({{bbox}});
  way["barrier"~"^(fence|wall|hedge|retaining_wall|gate)$"]({{bbox}});
  node["barrier"~"^(gate|lift_gate|swing_gate)$"]({{bbox}});
  way["highway"="service"]["service"="driveway"]({{bbox}});
);
out geom;
