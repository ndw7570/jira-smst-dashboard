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

type TabNavigationLinkProps = Omit<NavLinkProps, "className" | "end"> & { className?: string; active?: boolean };

const TabNavigationLink = forwardRef<HTMLAnchorElement, TabNavigationLinkProps>(
  ({ className, active, ...props }, forwardedRef) => (
    <NavLink
      ref={forwardedRef}
      end
      data-active={active ? "true" : undefined}
      className={({ isActive }) =>
        cx(
          "-mb-px flex shrink-0 items-center justify-center whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-all",
          isActive || active
            ? "border-ink text-ink"
            : "border-transparent text-ink-3 hover:border-line-strong hover:text-ink-2",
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
