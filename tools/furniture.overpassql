[out:json][timeout:120];
(
  node["amenity"~"^(bench|picnic_table|waste_basket|recycling|waste_disposal|bicycle_parking|drinking_water|post_box|telephone|vending_machine|bicycle_repair_station)$"]({{bbox}});
  node["leisure"="picnic_table"]({{bbox}});
  node["emergency"="phone"]({{bbox}});
  node["barrier"="bollard"]({{bbox}});
  node["tourism"="information"]["information"~"^(board|map)$"]({{bbox}});
);
out body;
