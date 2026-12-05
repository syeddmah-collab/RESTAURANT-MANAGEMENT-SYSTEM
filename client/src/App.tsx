import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import Home from "@/pages/Home";
import Login from "@/pages/Login";
import OrderTracking from "@/pages/OrderTracking";
import Workspace from "@/pages/Workspace";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

function Router() {
  return <Switch>
    <Route path="/" component={Home} />
    <Route path="/login" component={Login} />
    <Route path="/owner">{() => <Workspace expectedRole="owner" />}</Route>
    <Route path="/cashier">{() => <Workspace expectedRole="cashier" />}</Route>
    <Route path="/kitchen">{() => <Workspace expectedRole="kitchen" />}</Route>
    <Route path="/waiter">{() => <Workspace expectedRole="waiter" />}</Route>
    <Route path="/order/:orderCode">{params => <OrderTracking orderCode={params.orderCode} />}</Route>
    <Route path="/404" component={NotFound} />
    <Route component={NotFound} />
  </Switch>;
}

export default function App() {
  return <ErrorBoundary>
    <ThemeProvider defaultTheme="light">
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </ThemeProvider>
  </ErrorBoundary>;
}
