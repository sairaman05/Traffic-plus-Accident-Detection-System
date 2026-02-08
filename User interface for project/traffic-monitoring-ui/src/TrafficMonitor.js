import React, { useEffect, useState, useCallback } from "react";
import { supabase } from "./supabase";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
} from "recharts";
import "./TrafficMonitor.css";

const highTrafficAlertSound = new Audio("/alert-33762.mp3"); // Updated path
const accidentAlertSound = new Audio("/alert-33762.mp3"); // Updated path

function TrafficMonitor() {
  const [selectedCollection, setSelectedCollection] = useState("traffic_logs");
  const [data, setData] = useState([]);
  const [stats, setStats] = useState({
    totalVehicles: 0,
    avgLevel: 0,
    highTrafficAreas: 0,
    totalAccidents: 0,
  });
  const [error, setError] = useState(null);

  const collections = [
    { name: "traffic_logs", displayName: "Traffic Logs" },
    { name: "accidents", displayName: "Accidents" },
    { name: "areas", displayName: "Areas" },
    { name: "officers", displayName: "Officers" },
  ];

  const fetchData = useCallback(async (collection) => {
    setError(null);
    const selectQuery =
      collection === "traffic_logs" || collection === "accidents"
        ? "*, areas ( area_name )"
        : "*";

    let query = supabase.from(collection).select(selectQuery);

    if (collection === "traffic_logs" || collection === "accidents") {
      query = query.order("timestamp", { ascending: false }).limit(100);
    }

    const { data: result, error: fetchError } = await query;

    if (fetchError) {
      console.error(`Error fetching ${collection}:`, fetchError);
      setError(
        `Failed to fetch data for ${collection}. Details: ${fetchError.message}`
      );
      setData([]);
      return;
    }

    setData(result || []);

    if (collection === "traffic_logs" && result) {
      const recentLogs = result.slice(0, 20);
      const totalVehicles = recentLogs.reduce(
        (sum, item) => sum + (item.vehicle_count || 0),
        0
      );
      const highTrafficAreas = new Set(
        recentLogs
          .filter((item) => item.traffic_level === "High")
          .map((item) => item.areas.area_name)
      ).size;
      const avgLevel =
        result.length > 0
          ? result.reduce(
              (sum, item) =>
                sum +
                (item.traffic_level === "Low"
                  ? 1
                  : item.traffic_level === "Medium"
                  ? 2
                  : 3),
              0
            ) / result.length
          : 0;

      const { count: totalAccidents } = await supabase
        .from("accidents")
        .select("*", { count: "exact", head: true });
      setStats({ totalVehicles, avgLevel, highTrafficAreas, totalAccidents: totalAccidents || 0 });
    }
  }, []);

  useEffect(() => {
    fetchData(selectedCollection);
  }, [selectedCollection, fetchData]);

  // Preload audio files and handle initialization
  useEffect(() => {
    const preloadAudio = async () => {
      try {
        await Promise.all([
          new Promise((resolve) => {
            highTrafficAlertSound.oncanplaythrough = resolve;
            highTrafficAlertSound.load();
          }),
          new Promise((resolve) => {
            accidentAlertSound.oncanplaythrough = resolve;
            accidentAlertSound.load();
          }),
        ]);
        console.log("Audio files preloaded successfully");
      } catch (e) {
        console.error("Error preloading audio:", e);
      }
    };
    preloadAudio();
  }, []);

  // Effect for handling REAL-TIME ALERTS
  useEffect(() => {
    const handleInsert = (payload, table) => {
      console.log(`New insert on ${table}:`, payload.new);
      if (selectedCollection === table) {
        setData((currentData) => [payload.new, ...currentData].slice(0, 100)); // Limit to 100 items
      }
    };

    const accidentChannel = supabase
      .channel("public:accidents")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "accidents" },
        (payload) => {
          console.log("Accident payload received:", JSON.stringify(payload.new, null, 2)); // Detailed payload
          if (payload.new) { // Ensure payload.new exists
            // Ensure alert is always triggered
            alert(
              `🚨 ACCIDENT ALERT: A new accident has been reported in ${payload.new.area_name || 'unknown area'}! Check the logs.`
            );
            console.log("Accident alert displayed");

            // Attempt to play sound with fallback
            accidentAlertSound
              .play()
              .then(() => console.log("Accident alert sound played successfully"))
              .catch((e) => {
                console.error("Error playing accident alert sound:", e.message);
                // No fallback alert for sound failure, just log it
              });

            handleInsert(payload, "accidents");
            fetchData("accidents"); // Refresh accidents data
          }
        }
      )
      .subscribe((status, error) => {
        console.log("Accident channel status:", status);
        if (error) console.error("Accident channel error:", error.message);
      });

    const trafficChannel = supabase
      .channel("public:traffic_logs")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "traffic_logs" },
        (payload) => {
          console.log("Traffic payload received:", JSON.stringify(payload.new, null, 2)); // Detailed payload
          if (payload.new && payload.new.traffic_level === "High") {
            // Ensure alert is always triggered
            alert(
              `🚦 HIGH TRAFFIC ALERT: High traffic detected in ${payload.new.areas?.area_name || 'unknown area'}. Check the dashboard.`
            );
            console.log("High traffic alert displayed");

            // Attempt to play sound with fallback
            highTrafficAlertSound
              .play()
              .then(() => console.log("High traffic alert sound played successfully"))
              .catch((e) => {
                console.error("Error playing high traffic alert sound:", e.message);
                // No fallback alert for sound failure, just log it
              });
          }
          handleInsert(payload, "traffic_logs");
          fetchData("traffic_logs"); // Refresh traffic data
        }
      )
      .subscribe((status, error) => {
        console.log("Traffic channel status:", status);
        if (error) console.error("Traffic channel error:", error.message);
      });

    return () => {
      supabase.removeChannel(accidentChannel);
      supabase.removeChannel(trafficChannel);
    };
  }, [fetchData, selectedCollection]);

  const chartData =
    selectedCollection === "traffic_logs"
      ? data
          .map((item) => ({
            timestamp: new Date(item.timestamp).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
            }),
            level:
              item.traffic_level === "Low"
                ? 1
                : item.traffic_level === "Medium"
                ? 2
                : 3,
            vehicle_count: item.vehicle_count || 0,
            area_name: item.areas?.area_name || "Unknown",
          }))
          .reverse()
      : [];

  const getLevelText = (levelNum) =>
    levelNum === 1 ? "Low" : levelNum === 2 ? "Medium" : "High";

  const getTableColumns = () => {
    switch (selectedCollection) {
      case "traffic_logs":
        return [
          {
            key: "timestamp",
            label: "Time",
            render: (item) => new Date(item.timestamp).toLocaleString("en-IN"),
          },
          {
            key: "area_name",
            label: "Area Name",
            render: (item) => item.areas?.area_name || "Loading...",
          },
          { key: "traffic_level", label: "Traffic Level" },
          { key: "vehicle_count", label: "Vehicle Count" },
        ];
      case "accidents":
        return [
          {
            key: "timestamp",
            label: "Time",
            render: (item) => new Date(item.timestamp).toLocaleString("en-IN"),
          },
          {
            key: "area_name",
            label: "Area Name",
            render: (item) => item.area_name || "Loading...",
          },
          { key: "details", label: "Details" },
          { key: "traffic_density", label: "Traffic Density" },
        ];
      case "areas":
        return [
          { key: "area_name", label: "Area Name" },
          {
            key: "coordinates",
            label: "Coordinates",
            render: (item) => `Lat: ${item.latitude}, Lon: ${item.longitude}`,
          },
        ];
      case "officers":
        return [
          { key: "name", label: "Officer Name" },
          { key: "badge_number", label: "Badge Number" },
          { key: "contact", label: "Contact" },
          { key: "status", label: "Status" },
        ];
      default:
        return [];
    }
  };

  const columns = getTableColumns();

  return (
    <div className="traffic-monitor-container">
      <header className="tm-header">
        <h1>Police Real-Time Traffic Dashboard</h1>
        <div className="tm-select-wrapper">
          <select
            value={selectedCollection}
            onChange={(e) => setSelectedCollection(e.target.value)}
            className="tm-select"
          >
            {collections.map((col) => (
              <option key={col.name} value={col.name}>
                {col.displayName}
              </option>
            ))}
          </select>
        </div>
      </header>

      {error && <div className="tm-error-banner">{error}</div>}

      <main className="tm-main-content">
        {selectedCollection === "traffic_logs" && (
          <>
            <div className="tm-stats-grid">
              <div className="tm-stat-card">
                <h2>Total Vehicles (Recent)</h2>
                <p>{stats.totalVehicles}</p>
              </div>
              <div className="tm-stat-card">
                <h2>Avg. Traffic Level</h2>
                <p>{getLevelText(Math.round(stats.avgLevel))}</p>
              </div>
              <div className="tm-stat-card">
                <h2>High-Traffic Hotspots</h2>
                <p>{stats.highTrafficAreas}</p>
              </div>
              <div className="tm-stat-card">
                <h2>Total Accidents</h2>
                <p>{stats.totalAccidents}</p>
              </div>
            </div>
            <div className="tm-charts-grid">
              <div className="tm-chart-container">
                <h3>Traffic Level Over Time</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="timestamp" />
                    <YAxis domain={[0, 4]} ticks={[1, 2, 3]} tickFormatter={getLevelText} />
                    <Tooltip formatter={(value) => getLevelText(value)} />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="level"
                      stroke="#8884d8"
                      strokeWidth={2}
                      activeDot={{ r: 8 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="tm-chart-container">
                <h3>Vehicle Count Over Time</h3>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="timestamp" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="vehicle_count"
                      name="Vehicles"
                      stroke="#82ca9d"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        <div className="tm-table-container">
          <h3>
            {collections.find((c) => c.name === selectedCollection)?.displayName}{" "}
            Logs
          </h3>
          <div className="tm-table-wrapper">
            <table className="tm-table">
              <thead>
                <tr>{columns.map((col) => (
                  <th key={col.key}>{col.label}</th>
                ))}</tr>
              </thead>
              <tbody>
                {data.map((item) => (
                  <tr key={item.id}>
                    {columns.map((col) => (
                      <td key={col.key}>
                        {col.render ? col.render(item) : item[col.key] || "N/A"}
                      </td>
                    ))}
                  </tr>
                ))}
                {data.length === 0 && (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="tm-no-data"
                    >No data available for {selectedCollection}.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}

export default TrafficMonitor;