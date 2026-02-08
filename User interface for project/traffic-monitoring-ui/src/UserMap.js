// src/UserMap.js
import React, { useState, useEffect, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet-routing-machine';
import { supabase } from './supabase'; // Your Supabase client
import './UserMap.css';

// Custom red icon for alerts
const alertIcon = new L.Icon({
    iconUrl: 'https://cdn.rawgit.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
});


// Routing Machine Component
const Routing = ({ source, destination, setRouteInfo }) => {
    const map = useMap();
    const routingControlRef = useRef(null);

    useEffect(() => {
        if (!map || !source || !destination) return;

        if (routingControlRef.current) {
            map.removeControl(routingControlRef.current);
        }

        const routingControl = L.Routing.control({
            waypoints: [
                L.latLng(source.lat, source.lng),
                L.latLng(destination.lat, destination.lng)
            ],
            routeWhileDragging: true,
            showAlternatives: true, // Important for rerouting
            lineOptions: {
                styles: [{ color: '#007bff', opacity: 0.8, weight: 6 }]
            },
        }).addTo(map);

        routingControl.on('routesfound', function(e) {
            const routes = e.routes;
            const summary = routes[0].summary;
            // Format time
            const timeInMinutes = Math.round(summary.totalTime / 60);
            setRouteInfo({
                distance: (summary.totalDistance / 1000).toFixed(1), // km
                time: timeInMinutes, // minutes
                routes: routes // Store all found routes
            });
        });

        routingControlRef.current = routingControl;

        return () => {
            if (map && routingControlRef.current) {
                map.removeControl(routingControlRef.current);
            }
        };

    }, [map, source, destination, setRouteInfo]);

    return null;
};


function UserMap() {
    const [source, setSource] = useState(null);
    const [destination, setDestination] = useState(null);
    const [alerts, setAlerts] = useState([]);
    const [routeInfo, setRouteInfo] = useState(null);
    const [notification, setNotification] = useState('');
    const [loading, setLoading] = useState(false);

    // Fetch active alerts (recent high traffic and accidents)
    useEffect(() => {
        const fetchAlerts = async () => {
            const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
            
            // Fetch recent accidents
            const { data: accidentData, error: accidentError } = await supabase
                .from('accidents')
                .select('*, areas (*)')
                .gte('timestamp', twentyFourHoursAgo);

            // Fetch recent high-traffic logs
            const { data: trafficData, error: trafficError } = await supabase
                .from('traffic_logs')
                .select('*, areas (*)')
                .eq('traffic_level', 'High')
                .gte('timestamp', twentyFourHoursAgo);

            if (accidentError || trafficError) {
                console.error("Error fetching alerts:", accidentError || trafficError);
                return;
            }

            const combinedAlerts = [
                ...(accidentData || []).map(a => ({ ...a, type: 'Accident' })),
                ...(trafficData || []).map(t => ({ ...t, type: 'High Traffic' }))
            ];
            
            setAlerts(combinedAlerts.filter(alert => alert.areas)); // Only keep alerts with valid area data
        };

        fetchAlerts();
        const interval = setInterval(fetchAlerts, 60000); // Refresh alerts every minute
        return () => clearInterval(interval);
    }, []);

    // Check if the primary route intersects with any alerts
    useEffect(() => {
        if (!routeInfo || !alerts.length) return;

        const primaryRoute = routeInfo.routes[0];
        if (!primaryRoute) return;

        let conflictFound = false;
        for (const alert of alerts) {
            const alertPoint = L.latLng(alert.areas.latitude, alert.areas.longitude);
            // Check if any coordinate in the route is close to the alert
            for (const coord of primaryRoute.coordinates) {
                if (alertPoint.distanceTo(coord) < 1000) { // 1km radius for conflict
                    conflictFound = true;
                    break;
                }
            }
            if (conflictFound) break;
        }

        if (conflictFound) {
            // If there's an alternative route, suggest it
            if (routeInfo.routes.length > 1) {
                const alternativeRoute = routeInfo.routes[1];
                const newTime = Math.round(alternativeRoute.summary.totalTime / 60);
                setNotification(`⚠️ Alert on your primary route! Suggesting an alternative route that takes approx. ${newTime} minutes.`);
                // In a real app, you would visually switch to the alternative route here.
                // For now, we just notify.
            } else {
                setNotification(`⚠️ Alert on your route! No faster alternatives found. Proceed with caution.`);
            }
        }

    }, [routeInfo, alerts]);

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setNotification('');
        setRouteInfo(null);

        const sourceAddress = e.target.source.value;
        const destAddress = e.target.destination.value;
        
        // Basic Geocoding with a free API (e.g., Nominatim)
        const geocode = async (address) => {
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}`);
            const data = await response.json();
            if (data && data.length > 0) {
                return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
            }
            throw new Error(`Could not find coordinates for ${address}`);
        };

        try {
            const [sourceCoords, destCoords] = await Promise.all([geocode(sourceAddress), geocode(destAddress)]);
            setSource(sourceCoords);
            setDestination(destCoords);
        } catch (error) {
            setNotification(error.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="user-map-container">
            <div className="um-sidebar">
                <h2>Plan Your Route</h2>
                <p>Enter your start and end points to get the fastest route and receive real-time traffic alerts.</p>
                <form className="um-form" onSubmit={handleFormSubmit}>
                    <div className="um-input-group">
                        <label htmlFor="source">Starting Point</label>
                        <input id="source" name="source" type="text" placeholder="e.g., T. Nagar, Chennai" required className="um-input" />
                    </div>
                    <div className="um-input-group">
                        <label htmlFor="destination">Destination</label>
                        <input id="destination" name="destination" type="text" placeholder="e.g., Chennai International Airport" required className="um-input" />
                    </div>
                    <button type="submit" className="um-button" disabled={loading}>
                        {loading ? 'Calculating...' : 'Find Route'}
                    </button>
                </form>
                {notification && <div className="um-error">{notification}</div>}
                {routeInfo && (
                    <div className="um-route-summary">
                        <h3>Route Summary</h3>
                        <p><strong>Distance:</strong> {routeInfo.distance} km</p>
                        <p><strong>Estimated Time:</strong> {routeInfo.time} minutes</p>
                    </div>
                )}
            </div>
            <div className="um-map-wrapper">
                <MapContainer center={[13.0827, 80.2707]} zoom={12} className="leaflet-map">
                    <TileLayer
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    />
                    {source && destination && <Routing source={source} destination={destination} setRouteInfo={setRouteInfo} />}
                    {alerts.map(alert => (
                         <Marker key={alert.id} position={[alert.areas.latitude, alert.areas.longitude]} icon={alertIcon}>
                            <Popup>
                                <strong>{alert.type} Alert</strong><br/>
                                At: {alert.areas.area_name}<br/>
                                Reported: {new Date(alert.timestamp).toLocaleTimeString()}
                            </Popup>
                         </Marker>
                    ))}
                </MapContainer>
            </div>
        </div>
    );
}

export default UserMap;