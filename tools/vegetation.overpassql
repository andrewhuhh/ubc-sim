[out:json][timeout:120];
(
  way["barrier"="hedge"]({{bbox}});
  way["natural"="tree_row"]({{bbox}});
  node["natural"="tree"]({{bbox}});
  way["landuse"="residential"]({{bbox}});
  relation["landuse"="residential"]({{bbox}});
  way["leisure"="garden"]({{bbox}});
);
out geom;
