import React from 'react';
import { Link } from 'react-router-dom';
import "./Home.css";

function Home() {
  return (
    <div className="landing-page">
      <h1 className="landing-title"> Traffic Management System</h1>
      <div className="button-container">
        <Link to="/user">
          <button className="landing-button user-button">
            User
          </button>
        </Link>
        <Link to="/police">
          <button className="landing-button police-button">
            Police
          </button>
        </Link>
      </div>
    </div>
  );
}

export default Home;