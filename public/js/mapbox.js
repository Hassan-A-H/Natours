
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

  // The text itinerary stays visible until the initial map has loaded.
  map.once("load", () => {
    map.getContainer().parentElement.classList.add("map-ready");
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
      .setText(`Day ${loc.day}: ${loc.description}`)
      .addTo(map);

    // Extends map bounds to include current location
    bounds.extend(loc.coordinates);
  });

  map.fitBounds(bounds, {
    padding: window.innerWidth < 640 ? 45 : { top: 150, bottom: 120, left: 90, right: 90 },
    maxZoom: 12,
  });
};
