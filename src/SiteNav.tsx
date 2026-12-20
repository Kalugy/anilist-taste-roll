import { NavLink } from "react-router-dom";

export default function SiteNav() {
  return (
    <nav className="site-nav" aria-label="Primary">
      <NavLink to="/" end className={({ isActive }) => (isActive ? "on" : "")}>
        Taste Roll
      </NavLink>
      <NavLink
        to="/comparison-with-friends"
        className={({ isActive }) => (isActive ? "on" : "")}
      >
        Compare with friends
      </NavLink>
    </nav>
  );
}
