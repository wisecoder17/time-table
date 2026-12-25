import React from "react";
import { Link, useNavigate } from "react-router-dom";

/** Shown for a typed or old link: menus never offer what a role cannot use. */
export const NoAccess: React.FC<{ title?: string; message?: string }> = ({
  title = "You don't have access to this page",
  message = "If you need it for your work, contact an administrator.",
}) => {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-center text-center gap-3 py-16">
      <h1 className="text-xl font-black text-institutional-primary">{title}</h1>
      <p className="text-sm font-bold text-institutional-muted max-w-md">{message}</p>
      <div className="flex gap-4 mt-3">
        <button type="button" onClick={() => navigate(-1)} className="text-xs font-bold text-brick underline">
          Go back
        </button>
        <Link to="/dashboard" className="text-xs font-bold text-brick underline">
          Go to Overview
        </Link>
      </div>
    </div>
  );
};

export const NotFound = () => (
  <NoAccess title="Page not found" message="Check the address, or start again from the Overview." />
);
