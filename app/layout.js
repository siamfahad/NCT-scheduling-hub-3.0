import "./globals.css";
import { UserRoleProvider } from "@/components/UserContext";



export const metadata = {
  title: "NCT Scheduling",
  description: "Academic scheduling and operations management",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="light">
      <body className={`antialiased`}>
        <UserRoleProvider>
          {children}
        </UserRoleProvider>
      </body>
    </html>
  );
}
