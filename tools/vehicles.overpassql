[out:json][timeout:180];
(
  way["amenity"="parking"]({{bbox}});
  relation["amenity"="parking"]({{bbox}});
  way["highway"="service"]["service"="parking_aisle"]({{bbox}});
  way["amenity"="parking_space"]({{bbox}});
  way["highway"][~"^parking:(lane:)?(both|left|right)"~"."]({{bbox}});
  node["highway"="bus_stop"]({{bbox}});
  nwr["public_transport"="platform"]({{bbox}});
  nwr["amenity"="bus_station"]({{bbox}});
  nwr["public_transport"="station"]["bus"="yes"]({{bbox}});
  node["highway"="crossing"]({{bbox}});
);
out body geom;
