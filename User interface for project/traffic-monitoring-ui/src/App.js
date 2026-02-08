// App.js
import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Home from './Home';
import TrafficMonitor from './TrafficMonitor';
import UserMap from './UserMap';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/police" element={<TrafficMonitor />} />
        <Route path="/user" element={<UserMap />} />
      </Routes>
    </Router>
  );
}

export default App;