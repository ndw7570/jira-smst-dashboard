import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { NavLink, type NavLinkProps } from "react-router-dom";
import { cx, focusRing } from "../../lib/cx";

type TabNavigationProps = ComponentPropsWithoutRef<"nav">;

const TabNavigation = forwardRef<HTMLElement, TabNavigationProps>(({ className, children, ...props }, forwardedRef) => (
  <nav ref={forwardedRef} className="min-w-0" {...props}>
    <div
      className={cx(
        "flex items-center justify-start overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {children}
    </div>
  </nav>
));

TabNavigation.displayName = "TabNavigation";

type TabNavigationLinkProps = Omit<NavLinkProps, "className" | "end"> & { className?: string };

const TabNavigationLink = forwardRef<HTMLAnchorElement, TabNavigationLinkProps>(
  ({ className, ...props }, forwardedRef) => (
    <NavLink
      ref={forwardedRef}
      end
      className={({ isActive }) =>
        cx(
          "-mb-px flex shrink-0 items-center justify-center whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-all",
          isActive
            ? "border-gray-900 text-gray-900 dark:border-gray-50 dark:text-gray-50"
            : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700 dark:hover:border-gray-500 dark:hover:text-gray-300",
          focusRing,
          className,
        )
      }
      {...props}
    />
  ),
);

TabNavigationLink.displayName = "TabNavigationLink";

export { TabNavigation, TabNavigationLink };
