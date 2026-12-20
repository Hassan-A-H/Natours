/* eslint-disable*/

export const displayMap = (locations) => {
  mapboxgl.accessToken =
    "pk.eyJ1IjoiaGFzc29uYS05OCIsImEiOiJjbXh3MXdleTEwcHAwMnlzZHowc3AzZzl0In0.qiuwsUqtYDNf0oIPd3teLw";

  const map = new mapboxgl.Map({
    container: "map", // container ID
    style: "mapbox://styles/mapbox/streets-v12",
    // scrollZoom: false // style URL
    // interactive: false
    // center: [-74.5, 40], // starting position [lng, lat]
    // zoom: 9 // starting zoom
  });

  const bounds = new mapboxgl.LngLatBounds();

  locations.forEach((loc) => {
    // Create marker
    const el = document.createElement("div");
    el.className = "marker";

    // Add marker
    new mapboxgl.Marker(el, {
      element: el,
      anchor: "bottom",
    })
      .setLngLat(loc.coordinates)
      .addTo(map);

    // Add popup
    new mapboxgl.Popup({
      offset: 30,
    })
      .setLngLat(loc.coordinates)
      .setHTML(`<p>Day ${loc.day}: ${loc.description}</p>`)
      .addTo(map);

    // Extends map bounds to include current location
    bounds.extend(loc.coordinates);
  });

  map.fitBounds(bounds, {
    padding: {
      top: 200,
      bottom: 150,
      left: 100,
      right: 100,
    },
  });
};
