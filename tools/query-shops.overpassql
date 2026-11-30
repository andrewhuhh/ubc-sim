[out:json][timeout:120];
(
  nwr["shop"]({{bbox}});
  nwr["amenity"~"^(cafe|restaurant|fast_food|food_court|ice_cream|bar|pub|bank|pharmacy|post_office|bureau_de_change|dentist|doctors|clinic)$"]({{bbox}});
);
out geom;
