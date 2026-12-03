[out:json][timeout:120];
(
  node["amenity"~"^(bench|picnic_table|waste_basket|recycling|waste_disposal|bicycle_parking|drinking_water|post_box|telephone|vending_machine|bicycle_repair_station|bicycle_rental|toilets)$"]({{bbox}});
  node["leisure"="picnic_table"]({{bbox}});
  node["emergency"~"^(phone|fire_hydrant)$"]({{bbox}});
  node["barrier"="bollard"]({{bbox}});
  node["tourism"="information"]["information"~"^(board|map)$"]({{bbox}});
  node["man_made"="mast"]({{bbox}});
  node["power"~"^(pole|tower|transformer)$"]({{bbox}});
  node["man_made"~"^(street_cabinet|manhole)$"]({{bbox}});
  way["leisure"="playground"]({{bbox}});
);
out geom;
