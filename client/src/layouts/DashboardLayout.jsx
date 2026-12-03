
import { useState, useEffect } from "react";
import { Outlet } from "react-router-dom";

import Sidebar from "../components/dashboard/Sidebar";
import Header from "../components/dashboard/Header";

import "../styles/dashboard.css";

function DashboardLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    const savedPreference = localStorage.getItem("enersight-sidebar-open");
    return savedPreference === null ? true : savedPreference === "true";
  });

  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(max-width: 600px)").matches
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 600px)");

    const handleScreenChange = (event) => {
      setIsMobile(event.matches);
    };

    mediaQuery.addEventListener("change", handleScreenChange);

    return () => {
      mediaQuery.removeEventListener("change", handleScreenChange);
    };
  }, []);

  const toggleSidebar = () => {
    setIsSidebarOpen((previous) => {
      const next = !previous;

      if (!isMobile) {
        localStorage.setItem("enersight-sidebar-open", String(next));
      }

      return next;
    });
  };

  const closeSidebar = () => {
    setIsSidebarOpen(false);
  };

  return (
    <div className={`dashboard ${!isMobile && !isSidebarOpen ? "sidebar-collapsed" : ""}`}>

      <Sidebar
        isOpen={isSidebarOpen}
        onClose={isMobile ? closeSidebar : () => {}}
      />

      {isMobile && isSidebarOpen && (
        <div
          className="sidebar-overlay"
          onClick={closeSidebar}
        />
      )}

      <div className="main-content">
        <Header onMenuClick={toggleSidebar} />

        <Outlet />
      </div>

    </div>
  );
}

export default DashboardLayout;
