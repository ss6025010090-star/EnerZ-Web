
import "../../styles/sidebar.css";
import { NavLink } from "react-router-dom";

import {
  MdDashboard,
  MdOutlineLightbulb,
} from "react-icons/md";

import { FaBuilding } from "react-icons/fa";
import { RiRobot2Line } from "react-icons/ri";

import logo from "../../assets/logo.svg";

function Sidebar({ isOpen = false, onClose = () => {} }) {
  return (
    <aside className={`sidebar ${isOpen ? "sidebar-open" : ""}`}>
      <div className="logo">
        <div className="header-brand">
          <img src={logo} alt="Logo" className="header-logo" />
          <h2>EnerZ</h2>
        </div>
      </div>

      <nav className="sidebar-menu">
        <div className="menu-section">
          <p className="menu-title">Overview</p>

          <NavLink
            to="/"
            end
            onClick={onClose}
            className={({ isActive }) =>
              isActive ? "menu-item active" : "menu-item"
            }
          >
            <MdDashboard className="icon" />
            <span>Dashboard</span>
          </NavLink>
        </div>

        <div className="menu-section">
          <p className="menu-title">Building</p>

          <NavLink
            to="/first-floor"
            onClick={onClose}
            className={({ isActive }) =>
              isActive ? "menu-item active" : "menu-item"
            }
          >
            <FaBuilding className="icon" />
            <span>First Floor</span>
          </NavLink>

          <NavLink
            to="/second-floor"
            onClick={onClose}
            className={({ isActive }) =>
              isActive ? "menu-item active" : "menu-item"
            }
          >
            <FaBuilding className="icon" />
            <span>Second Floor</span>
          </NavLink>
        </div>

        <div className="menu-section">
          <p className="menu-title">AI Insight</p>

          <NavLink
            to="/ai-forecasting"
            onClick={onClose}
            className={({ isActive }) =>
              isActive ? "menu-item active" : "menu-item"
            }
          >
            <RiRobot2Line className="icon" />
            <span>AI Forecasting</span>
          </NavLink>
        </div>

        <div className="menu-section">
          <p className="menu-title">Action</p>

          <NavLink
            to="/action-plans"
            onClick={onClose}
            className={({ isActive }) =>
              isActive ? "menu-item active" : "menu-item"
            }
          >
            <MdOutlineLightbulb className="icon" />
            <span>Action Plans</span>
          </NavLink>
        </div>
      </nav>
    </aside>
  );
}

export default Sidebar;
