import { useState, useEffect, useRef } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { useAuth } from "../contexts/AuthContext"
import axios from "axios"
import toast from "react-hot-toast"
import { Package, LayoutDashboard, FileText, MapPin, Ticket, LogOut, Menu, X, BarChart, Bell, Users, Building, CheckSquare, ClipboardList, UserCheck, MessageCircle, CheckCircle, Moon, Sun, Gift, Trophy, Receipt, Calculator, Megaphone, Wallet, Shield, Search, Fuel } from "lucide-react"
import { socket } from "../utils/socket"
import { Activity as ActivityIcon } from "lucide-react"
import { useTheme } from "../contexts/ThemeContext"
import { useGeofence } from "../contexts/GeofenceContext"
import GeofenceGuard from "./GeofenceGuard"

const Layout = ({ children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarSearch, setSidebarSearch] = useState("")
  const [highlightedSearchIdx, setHighlightedSearchIdx] = useState(0)
  const desktopSearchInputRef = useRef(null)
  const [eDocketCount, setEDocketCount] = useState(0)
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0)
  const [tasksCount, setTasksCount] = useState(0)
  const [recentOrders, setRecentOrders] = useState([])
  const [isDropdownOpen, setIsDropdownOpen] = useState(false)
  const { logout, user } = useAuth()
  const isAdmin = user && (!user.role || user.role.toLowerCase() === 'admin' || user.role.toLowerCase() === 'main_admin')
  const { isDarkMode, toggleDarkMode } = useTheme()
  const { status: geofenceStatus, distanceMeters, isInsideGeofence, officeConfig, geofenceConfig, userAccessMode } = useGeofence()
  const location = useLocation()
  const navigate = useNavigate()

  const [unacceptedIncentivesCount, setUnacceptedIncentivesCount] = useState(0)
  const [walletRedemptionsCount, setWalletRedemptionsCount] = useState(0)
  const [pendingExpenseClaimsCount, setPendingExpenseClaimsCount] = useState(0)
  const [pendingFuelLogsCount, setPendingFuelLogsCount] = useState(0)
  const isAdminRef = useRef(Boolean(isAdmin))
  isAdminRef.current = Boolean(isAdmin)
  const prevCountRef = useRef(0)
  const prevPendingRef = useRef(0)
  const isFirstLoadRef = useRef(true)
  const audioRef = useRef(null)
  const [isAudioUnlocked, setIsAudioUnlocked] = useState(false)

  // Unlock audio context on first user interaction
  useEffect(() => {
    const unlockAudio = () => {
      // Create empty audio context to unlock
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        const ctx = new AudioContext();
        ctx.resume().then(() => ctx.close());
      }

      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
    };

    document.addEventListener('click', unlockAudio);
    document.addEventListener('touchstart', unlockAudio);
    document.addEventListener('keydown', unlockAudio);

    return () => {
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  // Function to show the persistent alert
  const showAlert = (message, updateCount, singleBookingId, counts = {}, bookingSource = null) => {
    if (!audioRef.current) {
      const audio = new Audio("/notification.mp3")
      audio.loop = true
      audio.play().catch(e => console.error("Audio play failed:", e))
      audioRef.current = audio
    }

    const originalTitle = document.title
    let isAlertTitle = false
    const titleInterval = setInterval(() => {
      document.title = isAlertTitle ? originalTitle : `(1) 🚨 New Alert!`
      isAlertTitle = !isAlertTitle
    }, 1000)

    toast((t) => (
      <div className="flex flex-col gap-3 min-w-[300px] bg-white p-1">
        <div className="flex items-center gap-3 border-b border-red-100 pb-2">
          <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center animate-pulse">
            <Bell className="h-5 w-5 text-red-600" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 leading-tight">Admin Notification</h4>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Real-time Update</p>
          </div>
        </div>

        <div className="py-1">
          <p className="text-sm text-gray-700 font-medium leading-relaxed">{message}</p>
          {(counts.newCount > 0 || counts.newPending > 0) && (
            <div className="mt-2 space-y-1">
              {counts.newCount > 0 && (
                <div className="flex items-center gap-2 text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded">
                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                  Pending E-Dockets: {counts.newCount}
                </div>
              )}
              {counts.newPending > 0 && (
                <div className="flex items-center gap-2 text-[11px] font-bold text-orange-600 bg-orange-50 px-2 py-1 rounded">
                  <div className="w-1.5 h-1.5 rounded-full bg-orange-500"></div>
                  Pending Online Orders: {counts.newPending}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-2 pt-2 border-t border-gray-100">
          <button
            onClick={() => {
              toast.dismiss(t.id)
              if (audioRef.current) {
                audioRef.current.pause()
                audioRef.current = null
              }
              clearInterval(titleInterval)
              document.title = originalTitle

              if (bookingSource === "Agent") {
                const date = counts.date ? counts.date.split('T')[0] : new Date().toISOString().split('T')[0]
                navigate(`/e-docket?id=${singleBookingId}&date=${date}`)
              } else if (updateCount === 1 && singleBookingId) {
                navigate(`/bookings/${singleBookingId}`)
              } else {
                navigate("/bookings")
              }
            }}
            className="flex-1 px-4 py-2.5 bg-orange-500 text-white rounded-xl hover:bg-orange-600 font-bold shadow-lg shadow-orange-100 transition-all active:scale-95 text-xs flex items-center justify-center gap-2"
          >
            <Package className="h-3.5 w-3.5" />
            {bookingSource === "Agent" ? "View E-Dockets" : (updateCount === 1 && singleBookingId ? "View Update" : "View Dashboard")}
          </button>
          <button
            onClick={() => {
              toast.dismiss(t.id)
              if (audioRef.current) {
                audioRef.current.pause()
                audioRef.current = null
              }
              clearInterval(titleInterval)
              document.title = originalTitle
            }}
            className="px-4 py-2.5 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 font-bold transition-all text-xs"
          >
            Dismiss
          </button>
        </div>
      </div>
    ), {
      duration: Infinity,
      position: 'top-right',
      style: { border: 'none', padding: '12px', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' },
    })
  }

  const showIncentiveAlert = (task) => {
    if (!audioRef.current) {
      const audio = new Audio("/notification.mp3")
      audio.play().catch(e => console.error("Audio play failed:", e))
    }

    toast((t) => (
      <div className="flex flex-col gap-3 min-w-[300px] bg-white p-1">
        <div className="flex items-center gap-3 border-b border-purple-100 pb-2">
          <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center animate-bounce">
            <Gift className="h-5 w-5 text-purple-600" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 leading-tight">New Incentive Challenge!</h4>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Earn Rewards</p>
          </div>
        </div>

        <div className="py-1">
          <p className="text-sm text-gray-700 font-medium leading-relaxed">{task.title}</p>
          <div className="mt-2 text-[11px] font-bold text-purple-600 bg-purple-50 px-2 py-1 rounded">
            Reward: {task.incentiveType === 'fixed' ? '₹' : ''}{task.incentiveValue}{task.incentiveType === 'percentage' ? '%' : ''}
          </div>
        </div>

        <div className="flex gap-2 pt-2 border-t border-gray-100">
          <button
            onClick={() => {
              toast.dismiss(t.id)
              navigate("/tracking-tasks")
            }}
            className="flex-1 px-4 py-2.5 bg-purple-500 text-white rounded-xl hover:bg-purple-600 font-bold shadow-lg shadow-purple-100 transition-all active:scale-95 text-xs flex items-center justify-center gap-2"
          >
            View Details
          </button>
          <button
            onClick={() => toast.dismiss(t.id)}
            className="px-4 py-2.5 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 font-bold transition-all text-xs"
          >
            Dismiss
          </button>
        </div>
      </div>
    ), {
      duration: 10000,
      position: 'top-center',
      style: { border: 'none', padding: '12px', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' },
    })
  }

  const showLeadAlert = (lead) => {
    if (!audioRef.current) {
      const audio = new Audio("/notification.mp3")
      audio.play().catch(e => console.error("Audio play failed:", e))
    }

    toast((t) => (
      <div className="flex flex-col gap-3 min-w-[300px] bg-white p-1">
        <div className="flex items-center gap-3 border-b border-blue-100 pb-2">
          <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center animate-pulse">
            <Users className="h-5 w-5 text-blue-600" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 leading-tight">New Lead Alert!</h4>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">From Main Website</p>
          </div>
        </div>

        <div className="py-1">
          <p className="text-sm text-gray-700 font-medium leading-relaxed">{lead.name} ({lead.phone})</p>
        </div>

        <div className="flex gap-2 pt-2 border-t border-gray-100">
          <button
            onClick={() => {
              toast.dismiss(t.id)
              navigate("/leads")
            }}
            className="flex-1 px-4 py-2.5 bg-blue-500 text-white rounded-xl hover:bg-blue-600 font-bold shadow-lg shadow-blue-100 transition-all active:scale-95 text-xs flex items-center justify-center gap-2"
          >
            View Leads
          </button>
          <button
            onClick={() => toast.dismiss(t.id)}
            className="px-4 py-2.5 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 font-bold transition-all text-xs"
          >
            Dismiss
          </button>
        </div>
      </div>
    ), {
      duration: Infinity,
      position: 'top-right',
      style: { border: 'none', padding: '12px', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' },
    })
  }

  const showWalletRedemptionAlert = (data) => {
    if (!audioRef.current) {
      const audio = new Audio("/notification.mp3")
      audio.play().catch(e => console.error("Audio play failed:", e))
    }

    toast((t) => (
      <div className="flex flex-col gap-3 min-w-[300px] bg-white p-1">
        <div className="flex items-center gap-3 border-b border-emerald-100 pb-2">
          <div className="w-10 h-10 bg-emerald-100 rounded-full flex items-center justify-center animate-pulse">
            <Gift className="h-5 w-5 text-emerald-600" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 leading-tight">EP Wallet Redemption!</h4>
            <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Payout Request</p>
          </div>
        </div>

        <div className="py-1">
          <p className="text-sm text-gray-700 font-medium leading-relaxed">
            <span className="font-bold">{data.userName || "Staff"}</span> requested to redeem{" "}
            <span className="font-bold text-emerald-600">{data.pointsRequested || 1000} EP Pts (₹{data.rupeeValue || data.pointsRequested || 1000})</span>
          </p>
          {data.paymentMethod && (
            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                data.paymentMethod === "Salary Add-on"
                  ? "bg-violet-100 text-violet-700"
                  : data.paymentMethod === "Bank Transfer"
                  ? "bg-blue-100 text-blue-700"
                  : "bg-emerald-100 text-emerald-700"
              }`}>
                Method: {data.paymentMethod}
              </span>
              {data.payoutDetails && (
                <span className="text-[11px] font-medium text-gray-600">{data.payoutDetails}</span>
              )}
            </div>
          )}
          {data.paymentMethod === "Salary Add-on" && (
            <p className="mt-1 text-[11px] font-medium text-violet-600">
              Will auto-fetch in User Management → Release Salary.
            </p>
          )}
          {data.staffNote && (
            <p className="mt-1 text-xs text-gray-500 italic">"{data.staffNote}"</p>
          )}
        </div>

        <div className="flex gap-2 pt-2 border-t border-gray-100">
          <button
            onClick={() => {
              toast.dismiss(t.id)
              navigate("/ep-wallet")
            }}
            className="flex-1 px-4 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 font-bold shadow-lg shadow-emerald-100 transition-all active:scale-95 text-xs flex items-center justify-center gap-2"
          >
            Review &amp; Pay
          </button>
          <button
            onClick={() => toast.dismiss(t.id)}
            className="px-4 py-2.5 bg-gray-100 text-gray-600 rounded-xl hover:bg-gray-200 font-bold transition-all text-xs"
          >
            Dismiss
          </button>
        </div>
      </div>
    ), {
      duration: 15000,
      position: 'top-right',
      style: { border: 'none', padding: '12px', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' },
    })
  }

  const fetchCount = async (silent = false) => {
    try {
      const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
      if (!token) return

      const resDocket = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/edocket-count`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      const newCount = resDocket.data.count || 0

      const resStats = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/stats/dashboard`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      const newPending = resStats.data.pendingBookings || 0

      const resActivity = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/stats/recent-rider-activity`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      const recentActivity = resActivity.data || []

      const resRecent = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/stats/pending-recent`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setRecentOrders(resRecent.data || [])

      if (!silent && !isFirstLoadRef.current) {
        if (newCount > prevCountRef.current || newPending > prevPendingRef.current) {
          const msg = newCount > prevCountRef.current ? "New E-Docket intake bookings have arrived." : "New Online Orders have arrived."
          showAlert(msg, 1, null, { newCount, newPending })
        }
      }

      const resTasks = await axios.get(`${import.meta.env.VITE_API_URL}/api/bookings/tasks/tomorrow-count`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      setTasksCount(resTasks.data.count || 0)

      try {
        const resIncentives = await axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/unaccepted-count`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        setUnacceptedIncentivesCount(resIncentives.data.count || 0)
      } catch (err) {
        // ignore if not staff or error
      }

      if (isAdminRef.current) {
        try {
          const resWallet = await axios.get(`${import.meta.env.VITE_API_URL}/api/incentives/wallet/pending-count`, {
            headers: { Authorization: `Bearer ${token}` }
          })
          setWalletRedemptionsCount(resWallet.data.count || 0)
        } catch (err) {
          // ignore if not admin or error
        }
        try {
          const resClaims = await axios.get(`${import.meta.env.VITE_API_URL}/api/expenses/staff-claim/pending-count`, {
            headers: { Authorization: `Bearer ${token}` }
          })
          setPendingExpenseClaimsCount(resClaims.data.count || 0)
        } catch (err) {
          // ignore
        }
        try {
          const resFuel = await axios.get(`${import.meta.env.VITE_API_URL}/api/rider-fuel/pending-count`, {
            headers: { Authorization: `Bearer ${token}` }
          })
          setPendingFuelLogsCount(resFuel.data.count || 0)
        } catch (err) {
          // ignore
        }
      }

      prevCountRef.current = newCount
      prevPendingRef.current = newPending
      setEDocketCount(newCount)
      setPendingOrdersCount(newPending)
      isFirstLoadRef.current = false
    } catch (error) {
      console.error("Fetch count error:", error)
    }
  }

  // Socket Connection & Listeners
  useEffect(() => {
    const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
    if (token) {
      socket.connect()

      socket.on("new_booking", (data) => {
        console.log("🔥 Real-time Booking:", data)
        showAlert(`New ${data.serviceType} Booking ${data.bookingId} from ${data.senderName}`, 1, data.bookingId, { date: data.createdAt }, data.bookingSource)
        fetchCount(true)
      })

      socket.on("status_update", (data) => {
        console.log("🚚 Real-time Status (Silent Refresh):", data)
        fetchCount(true)
      })

      socket.on("new_incentive_task", (data) => {
        console.log("🎁 Real-time Incentive Task:", data)
        showIncentiveAlert(data)
      })

      socket.on("new_lead", (data) => {
        console.log("👤 Real-time Lead:", data)
        showLeadAlert(data)
      })

      socket.on("wallet_redemption_request", (data) => {
        console.log("💰 Real-time EP Wallet Redemption Request:", data)
        if (isAdminRef.current) {
          showWalletRedemptionAlert(data)
          fetchCount(true)
        }
      })

      socket.on("wallet_redemption_updated", () => {
        fetchCount(true)
      })

      socket.on("new_staff_expense_claim", (data) => {
        if (isAdminRef.current) {
          toast.success(`🧾 ${data.staffName || "Staff"} submitted ₹${data.amount} expense claim (${data.category})`)
          fetchCount(true)
        }
      })

      socket.on("staff_expense_updated", () => {
        fetchCount(true)
      })

      socket.on("new_rider_fuel_log", (data) => {
        if (isAdminRef.current) {
          toast.success(`⛽ ${data.riderName || "Rider"} logged ${data.distanceKm} km (₹${Math.round(data.fuelAmount || 0)})`)
          fetchCount(true)
        }
      })

      socket.on("rider_fuel_updated", () => {
        fetchCount(true)
      })
    }

    fetchCount()
    const interval = setInterval(() => fetchCount(true), 30000)

    return () => {
      clearInterval(interval)
      socket.off("new_booking")
      socket.off("status_update")
      socket.off("new_incentive_task")
      socket.off("new_lead")
      socket.off("wallet_redemption_request")
      socket.off("wallet_redemption_updated")
      socket.off("new_staff_expense_claim")
      socket.off("staff_expense_updated")
      socket.off("new_rider_fuel_log")
      socket.off("rider_fuel_updated")
      socket.disconnect()
    }
  }, [])

  const allNavigation = [
    { name: "Dashboard", href: "/", icon: LayoutDashboard, keywords: "home overview summary kpi stats" },
    { name: "Booking", href: "/bookings", icon: FileText, badge: pendingOrdersCount, keywords: "orders shipments bookings status payment verification" },
    { name: "E-Docket", href: "/e-docket", icon: Package, badge: eDocketCount, keywords: "edocket agent intake bookings" },
    { name: "Sales Report", href: "/sales-report", icon: BarChart, keywords: "sales revenue profit pnl ceo report margin" },
    { name: "Web Analytics", href: "/analytics", icon: ActivityIcon, keywords: "website traffic visitors analytics" },
    { name: "Performance", href: "/performance", icon: Trophy, keywords: "leaderboard staff score ranking stats" },
    { name: "Incentive Report", href: "/incentive-report", icon: FileText, keywords: "incentives commission payout staff report" },
    { name: "EP Wallet", href: "/ep-wallet", icon: Gift, badge: isAdmin ? walletRedemptionsCount : undefined, keywords: "points wallet redeem bonus deduction rewards" },
    { name: "Pincodes", href: "/pincodes", icon: MapPin, keywords: "pincode serviceability edl zones delivery" },
    { name: "Coupons", href: "/coupons", icon: Ticket, keywords: "promo discount offer codes" },
    { name: "Create Order", href: "/manual-booking", icon: Ticket, keywords: "manual booking new order parcel" },
    { name: "Tasks", href: "/tasks", icon: CheckSquare, badge: tasksCount, keywords: "todo daily tasks work" },
    { name: isAdmin ? "Tasks Management" : "Staff Tasks", href: "/tracking-tasks", icon: ClipboardList, badge: unacceptedIncentivesCount, keywords: "assign tracking staff tasks" },
    { name: "Communication", href: "/communication", icon: Megaphone, keywords: "announcements notices messages broadcast" },
    { name: "Attendance", href: "/attendance", icon: UserCheck, keywords: "checkin checkout punch attendance" },
    { name: "Attendance Report", href: "/attendance-report", icon: FileText, keywords: "attendance logs monthly leaves hours" },
    { name: "User Management", href: "/user-management", icon: Users, keywords: "staff employees users roles salary permissions" },
    { name: "Payroll & Salary", href: "/payroll", icon: Wallet, keywords: "salary payslip payroll wages monthly" },
    { name: isAdmin ? "Rider Fuel & KM" : "My Fuel & KM", href: "/rider-fuel", icon: Fuel, badge: isAdmin ? pendingFuelLogsCount : undefined, keywords: "rider fuel km kilometer odometer petrol diesel two four wheeler allowance" },
    { name: isAdmin ? "Expense Tracker" : "Submit Expense", href: "/expense-tracker", icon: Receipt, badge: isAdmin ? pendingExpenseClaimsCount : undefined, keywords: "expenses submit claim rent electricity fuel travel reimbursement dilution profit margin ceo" },
    { name: "Petty Cash Wallet", href: "/petty-cash", icon: Wallet, keywords: "petty cash wallet cod cash received collect balance staff float" },
    { name: "Corporate Partners", href: "/partners", icon: Building, keywords: "b2b partner api key mou vendor client" },
    { name: "Invoice Builder", href: "/invoice-builder", icon: Receipt, keywords: "invoice billing gst pdf receipt" },
    { name: "Quotation Builder", href: "/quotation-builder", icon: Calculator, keywords: "quote quotation estimate price rate" },
    { name: "Courier Dockets", href: "/docket-management", icon: ClipboardList, keywords: "awb docket inventory dtdc delhivery bluedart" },
    { name: "Manage Queries", href: "/queries", icon: MessageCircle, keywords: "raise query leave issue application support tickets queries help" },
    { name: "Leads", href: "/leads", icon: Users, keywords: "crm inquiries followup pipeline hot warm cold whatsapp" },
    { name: "Offices", href: "/offices", icon: Building, keywords: "branch hubs geofence location office" },
    { name: "Access Control", href: "/access-control", icon: UserCheck, keywords: "security permissions access roles" },
  ]

  const defaultStaffAllowed = [
    "Dashboard", "Booking", "E-Docket", "Pincodes", "Create Order",
    "Corporate Partners", "Partner Management", "Invoice Builder", "Quotation Builder", "Communication", "Staff Tasks", "Tasks Management", "Manage Queries",
    "Courier Dockets", "Docket Management", "Leads", "Performance", "EP Wallet", "Submit Expense", "Petty Cash Wallet", "Expense Tracker", "Rider Fuel & KM", "My Fuel & KM"
  ];

  const navigation = isAdmin
    ? allNavigation
    : allNavigation.filter(item => {
      if (user?.permissions && Array.isArray(user.permissions) && user.permissions.length > 0) {
        if (user.permissions.includes("ALL")) return true;
        if (
          item.name === "Manage Queries" ||
          item.name === "EP Wallet" ||
          item.name === "Submit Expense" ||
          item.name === "Petty Cash Wallet" ||
          item.name === "Expense Tracker" ||
          item.name === "Rider Fuel & KM" ||
          item.name === "My Fuel & KM" ||
          item.href === "/expense-tracker" ||
          item.href === "/petty-cash"
        ) return true;
        return user.permissions.includes(item.name) ||
          user.permissions.includes(item.name.replace("My ", "Staff ")) ||
          (item.name === "Corporate Partners" && user.permissions.includes("Partner Management")) ||
          (item.name === "Courier Dockets" && user.permissions.includes("Docket Management"));
      }
      return defaultStaffAllowed.includes(item.name);
    }).map(item => {
      if (item.name === "Manage Queries") return { ...item, name: "Raise Query / Leave" }
      if (item.name === "Staff Tasks" || item.name === "Tasks Management") return { ...item, name: "My Tasks" }
      return item
    });

  // Score & filter navigation items when user types in sidebar search (substring + keyword + fuzzy subsequence)
  const trimmedSearch = sidebarSearch.trim().toLowerCase()
  const filteredNavigation = trimmedSearch
    ? navigation
      .map((item) => {
        const nameLower = item.name.toLowerCase()
        const words = nameLower.split(/[\s&/-]+/)
        const keywordsLower = (item.keywords || "").toLowerCase()
        const hrefLower = (item.href || "").toLowerCase()

        let score = 0
        let matchedHint = null

        if (nameLower.startsWith(trimmedSearch)) {
          score = 100
        } else if (words.some((w) => w.startsWith(trimmedSearch))) {
          score = 85
        } else if (nameLower.includes(trimmedSearch)) {
          score = 70
        } else {
          // Check multi-word tokens or keyword matches
          const tokens = trimmedSearch.split(/\s+/).filter(Boolean)
          const allTokensMatch = tokens.every(
            (t) => nameLower.includes(t) || keywordsLower.includes(t) || hrefLower.includes(t)
          )
          if (allTokensMatch) {
            score = 50
            const kwMatch = (item.keywords || "").split(/\s+/).find((k) => k.toLowerCase().includes(tokens[0]))
            if (kwMatch && !nameLower.includes(tokens[0])) matchedHint = kwMatch
          } else if (trimmedSearch.length >= 2) {
            // Ordered character subsequence match for typo-tolerant "similar thing" lookup
            let qi = 0
            for (let i = 0; i < nameLower.length && qi < trimmedSearch.length; i++) {
              if (nameLower[i] === trimmedSearch[qi]) qi++
            }
            if (qi === trimmedSearch.length) {
              score = 25
            }
          }
        }

        return score > 0 ? { ...item, _score: score, _matchedHint: matchedHint } : null
      })
      .filter(Boolean)
      .sort((a, b) => b._score - a._score)
    : navigation

  useEffect(() => {
    setHighlightedSearchIdx(0)
  }, [trimmedSearch])

  useEffect(() => {
    const onGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        desktopSearchInputRef.current?.focus()
      }
    }
    window.addEventListener("keydown", onGlobalKeyDown)
    return () => window.removeEventListener("keydown", onGlobalKeyDown)
  }, [])

  const handleSearchKeyDown = (e, isMobile) => {
    if (!trimmedSearch) {
      if (e.key === "Escape") e.currentTarget.blur()
      return
    }
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setHighlightedSearchIdx((i) => (filteredNavigation.length ? (i + 1) % filteredNavigation.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setHighlightedSearchIdx((i) => (filteredNavigation.length ? (i - 1 + filteredNavigation.length) % filteredNavigation.length : 0))
    } else if (e.key === "Enter" && filteredNavigation.length > 0) {
      e.preventDefault()
      const target = filteredNavigation[highlightedSearchIdx] || filteredNavigation[0]
      if (target) {
        navigate(target.href)
        setSidebarSearch("")
        if (isMobile) setSidebarOpen(false)
      }
    } else if (e.key === "Escape") {
      setSidebarSearch("")
    }
  }

  const renderSidebarSearchAndNav = (isMobile = false) => (
    <>
      <div className="px-3 pt-2.5 pb-1.5 relative">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 pointer-events-none" />
          <input
            ref={isMobile ? undefined : desktopSearchInputRef}
            type="text"
            value={sidebarSearch}
            onChange={(e) => setSidebarSearch(e.target.value)}
            onKeyDown={(e) => handleSearchKeyDown(e, isMobile)}
            placeholder="Quick search... (⌘K)"
            aria-label="Search sidebar menu"
            className="w-full pl-8 pr-7 py-1.5 text-xs font-semibold rounded-xl bg-gray-100/80 dark:bg-white/5 border border-gray-200/80 dark:border-white/10 text-gray-800 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500 focus:bg-white dark:focus:bg-[#141414] transition-all"
          />
          {sidebarSearch && (
            <button
              type="button"
              onClick={() => setSidebarSearch("")}
              className="absolute right-2 p-0.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-200/60 dark:hover:bg-white/10 transition-colors"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Floating Quick-Match Pop-Out when typing */}
        {trimmedSearch && (
          <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500">
            <span>{filteredNavigation.length} {filteredNavigation.length === 1 ? "match" : "matches"}</span>
            {filteredNavigation.length > 0 && <span>↵ Open</span>}
          </div>
        )}
      </div>

      <nav className="flex-1 px-3 py-1 space-y-0.5 overflow-y-auto custom-scrollbar">
        {filteredNavigation.length === 0 ? (
          <div className="mx-1 mt-2 p-4 rounded-xl border border-dashed border-gray-200 dark:border-white/10 bg-gray-50/70 dark:bg-white/[0.02] text-center">
            <p className="text-xs font-bold text-gray-500 dark:text-gray-400">No menu matches "{sidebarSearch}"</p>
            <button
              type="button"
              onClick={() => setSidebarSearch("")}
              className="mt-2 text-[11px] font-bold text-primary-600 dark:text-primary-400 hover:underline"
            >
              Show all pages
            </button>
          </div>
        ) : (
          filteredNavigation.map((item, idx) => {
            const isActive = location.pathname === item.href
            const isSearchPopped = Boolean(trimmedSearch)
            const isKeyboardSelected = isSearchPopped && idx === highlightedSearchIdx
            return (
              <Link
                key={item.name}
                to={item.href}
                onClick={() => {
                  if (isMobile) setSidebarOpen(false)
                  if (isSearchPopped) setSidebarSearch("")
                }}
                onMouseEnter={() => isSearchPopped && setHighlightedSearchIdx(idx)}
                className={`group flex items-center justify-between px-3 py-1.5 rounded-xl text-sm font-bold transition-all duration-200 ${isActive
                    ? "bg-gradient-to-r from-primary-600 to-primary-500 text-white shadow-lg shadow-primary-500/25"
                    : isKeyboardSelected
                      ? "bg-primary-50 dark:bg-primary-500/15 text-primary-700 dark:text-primary-300 ring-1 ring-primary-500/30 shadow-sm translate-x-0.5"
                      : isSearchPopped
                        ? "bg-gray-50/80 dark:bg-white/[0.03] text-gray-700 dark:text-gray-200 hover:bg-primary-50/60 dark:hover:bg-white/10"
                        : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-white/5 hover:text-gray-900 dark:hover:text-white hover:scale-[1.01]"
                  }`}
              >
                <div className="flex items-center min-w-0">
                  <item.icon
                    className={`h-5 w-5 mr-3 shrink-0 transition-transform duration-200 ${isActive
                        ? "text-white"
                        : isKeyboardSelected
                          ? "text-primary-600 dark:text-primary-400 scale-110"
                          : "text-gray-400 group-hover:text-primary-500 group-hover:scale-110"
                      }`}
                  />
                  <div className="truncate">
                    <span className="truncate block leading-tight">{item.name}</span>
                    {item._matchedHint && (
                      <span className={`text-[10px] font-semibold block leading-tight ${isActive ? "text-white/80" : "text-primary-500/80 dark:text-primary-400/80"}`}>
                        matched: {item._matchedHint}
                      </span>
                    )}
                  </div>
                </div>
                {item.badge > 0 && (
                  <span className={`inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-black rounded-full shrink-0 ml-2 ${isActive ? "bg-white text-primary-600" : "bg-red-500 text-white shadow-sm shadow-red-500/30"}`}>
                    {item.badge}
                  </span>
                )}
              </Link>
            )
          })
        )}
      </nav>
    </>
  )

  const handleLogout = () => {
    logout()
    navigate("/login")
  }

  // Find active route name for dynamic header
  const activeRouteName = navigation.find(n => n.href === location.pathname)?.name || "Dashboard"

  return (
    <div className="min-h-screen bg-[#f8fafc] font-sans selection:bg-primary-200 selection:text-primary-900">
      {/* Mobile sidebar */}
      <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? "block" : "hidden"}`}>
        <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm transition-opacity" onClick={() => setSidebarOpen(false)} />
        <div className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white shadow-2xl transform transition-transform duration-300">
          <div className="flex h-16 items-center justify-between px-3 border-b border-gray-100 dark:border-white/10 bg-white dark:bg-[#0A0A0A] transition-colors duration-300">
            <Link to="/dashboard" onClick={() => setSidebarOpen(false)} className="flex items-center group">
              <div className="bg-white px-2 py-1 rounded-xl shadow-sm border border-gray-200/90 dark:border-white/10 flex items-center justify-center h-12 w-48 overflow-hidden">
                <img
                  src="/logo-cropped.png?v=6"
                  alt="Engineers Parcel"
                  className="h-full w-full object-contain scale-110 transition-transform duration-300 group-hover:scale-120"
                />
              </div>
            </Link>
            <button onClick={() => setSidebarOpen(false)} className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-white/10 text-gray-500 dark:text-gray-400 transition-colors">
              <X className="h-6 w-6" />
            </button>
          </div>
          {renderSidebarSearchAndNav(true)}
          <div className="p-3 border-t border-gray-100 bg-gray-50/50 flex items-center justify-between mt-auto">
            <button
              onClick={handleLogout}
              className="flex items-center justify-center w-full px-3 py-2 text-sm font-bold text-red-600 bg-red-50 hover:bg-red-100 hover:text-red-700 rounded-xl transition-all duration-300 group shadow-sm hover:shadow-md"
            >
              <LogOut className="h-4 w-4 mr-2 group-hover:scale-110 transition-transform" />
              Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* Desktop sidebar */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col z-40">
        <div className="flex flex-col h-full bg-white dark:bg-[#0A0A0A] border-r border-gray-100 dark:border-white/10 shadow-[4px_0_24px_rgba(0,0,0,0.02)] transition-colors duration-300">
          <div className="flex h-16 items-center px-3 border-b border-gray-100/80 dark:border-white/10 bg-white dark:bg-[#0A0A0A] transition-colors duration-300">
            <Link to="/dashboard" className="flex items-center w-full group">
              <div className="bg-white px-2 py-1 rounded-xl shadow-sm border border-gray-200/90 dark:border-white/10 flex items-center justify-center w-full h-12 overflow-hidden">
                <img
                  src="/logo-cropped.png?v=6"
                  alt="Engineers Parcel"
                  className="h-full w-full object-contain scale-110 transition-transform duration-300 group-hover:scale-120"
                />
              </div>
            </Link>
          </div>
          {renderSidebarSearchAndNav(false)}
          <div className="p-3 border-t border-gray-100 dark:border-white/10 bg-gray-50/50 dark:bg-black/50 flex items-center justify-between mt-auto transition-colors duration-300">
            {/* Compact User Profile Snippet */}
            <div className="flex items-center gap-2 overflow-hidden max-w-[70%]">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-800 dark:to-gray-900 border border-white dark:border-white/10 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
                <span className="font-black text-gray-500 dark:text-gray-400 text-sm uppercase">
                  {user?.name ? user.name.charAt(0) : (user?.username ? user.username.charAt(0) : 'A')}
                </span>
              </div>
              <div className="flex-1 overflow-hidden">
                <p className="text-sm font-extrabold text-gray-900 dark:text-white truncate capitalize leading-tight">{user?.name || user?.username || 'Admin'}</p>
                <p className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider leading-none mt-0.5">{user?.role || 'System Admin'}</p>
              </div>
            </div>

            <button
              onClick={handleLogout}
              title="Sign Out"
              className="p-2 text-red-500 hover:text-red-700 dark:hover:text-red-400 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 rounded-lg transition-all duration-300 shadow-sm border border-red-100 dark:border-red-500/10 hover:shadow-md group shrink-0"
            >
              <LogOut className="h-4 w-4 group-hover:scale-110 transition-transform" />
            </button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="lg:pl-64 flex flex-col min-h-screen bg-gray-50 dark:bg-[#0A0A0A] transition-colors duration-300">

        {/* Top bar (Glassmorphism) */}
        <div className="sticky top-0 z-30 flex h-16 items-center gap-x-4 bg-white/70 dark:bg-[#0A0A0A]/70 backdrop-blur-xl border-b border-gray-100/50 dark:border-white/10 px-4 shadow-[0_4px_30px_rgba(0,0,0,0.02)] sm:gap-x-6 sm:px-6 lg:px-8 transition-colors duration-300">
          <button type="button" className="-m-2.5 p-2.5 text-gray-700 dark:text-gray-300 lg:hidden hover:bg-gray-100 dark:hover:bg-white/5 rounded-full transition-colors" onClick={() => setSidebarOpen(true)}>
            <Menu className="h-6 w-6" />
          </button>
          <div className="flex flex-1 gap-x-4 self-stretch lg:gap-x-6 items-center">

            {/* Dynamic Page Title */}
            <div className="flex items-center gap-x-4 lg:gap-x-6">
              <h1 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white tracking-tight capitalize">
                {activeRouteName}
              </h1>
            </div>

            {/* Right side - Notifications & Theme */}
            <div className="flex flex-1 justify-end items-center gap-x-3 sm:gap-x-4">

              {/* Office Geofence Status Badge */}
              {isAdmin ? (
                <div
                  title="Master Admin: Global unrestricted access"
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold rounded-full border border-blue-200 dark:border-blue-800 shadow-2xs"
                >
                  <Shield className="w-3.5 h-3.5 text-blue-600" />
                  <span>Admin Access</span>
                </div>
              ) : geofenceConfig?.enforceGeofence === false ? (
                <div
                  title="Workplace Enforcement Bypassed: Login allowed anywhere"
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-full border border-emerald-200 dark:border-emerald-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <Building className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Gate Disabled (Anywhere)</span>
                </div>
              ) : (userAccessMode === "global" || geofenceConfig?.globalMode === "global") ? (
                <div
                  title="Global Remote: Allowed worldwide"
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 text-xs font-bold rounded-full border border-purple-200 dark:border-purple-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-purple-500"></span>
                  <span>🌍 Global Remote</span>
                </div>
              ) : (userAccessMode === "pan_india" || geofenceConfig?.globalMode === "pan_india") ? (
                <div
                  title="Pan-India Access: Allowed anywhere in India"
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-bold rounded-full border border-amber-200 dark:border-amber-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span>🇮🇳 Pan-India Remote</span>
                </div>
              ) : geofenceStatus === "checking" ? (
                <div
                  title="Connecting to GPS to verify physical presence..."
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-bold rounded-full border border-amber-200 dark:border-amber-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
                  <MapPin className="w-3.5 h-3.5 text-amber-600" />
                  <span>Verifying Location...</span>
                </div>
              ) : isInsideGeofence ? (
                <div
                  title={`Verified inside ${officeConfig?.name || 'Office'} (${distanceMeters != null ? `${distanceMeters}m` : '0m'} from office)`}
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-full border border-emerald-200 dark:border-emerald-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{officeConfig?.name?.includes("IIT ISM") ? "IIT (ISM) Dhanbad" : (officeConfig?.name || "Office")} ({distanceMeters != null && distanceMeters > 0 ? `${distanceMeters}m` : 'Verified'})</span>
                </div>
              ) : geofenceStatus === "denied_permission" ? (
                <div
                  title="Location permission was denied in your browser"
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-full border border-rose-200 dark:border-rose-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                  <MapPin className="w-3.5 h-3.5 text-rose-600" />
                  <span>Location Permission Denied</span>
                </div>
              ) : (
                <div
                  title="Outside authorized office geofence"
                  className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-full border border-rose-200 dark:border-rose-800 shadow-2xs"
                >
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>
                  <MapPin className="w-3.5 h-3.5 text-rose-600" />
                  <span>Outside Office ({distanceMeters != null ? (distanceMeters > 1000 ? `${(distanceMeters / 1000).toFixed(1)}km` : `${distanceMeters}m`) : 'Restricted'})</span>
                </div>
              )}

              {/* Dark Mode Toggle */}
              <button
                onClick={toggleDarkMode}
                className="relative p-2.5 text-gray-500 dark:text-gray-400 hover:text-primary-600 dark:hover:text-primary-500 bg-gray-50 dark:bg-white/5 hover:bg-primary-50 dark:hover:bg-white/10 border border-gray-100 dark:border-white/5 rounded-full transition-all duration-300 shadow-sm"
              >
                {isDarkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </button>

              <div className="relative">
                <button
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  className="relative p-2.5 text-gray-500 dark:text-gray-400 hover:text-primary-600 dark:hover:text-primary-500 bg-gray-50 dark:bg-white/5 hover:bg-primary-50 dark:hover:bg-white/10 border border-gray-100 dark:border-white/5 rounded-full transition-all duration-300 shadow-sm"
                >
                  <span className="sr-only">View notifications</span>
                  <Bell className="h-5 w-5" />
                  {pendingOrdersCount > 0 && (
                    <span className="absolute -top-1 -right-1 inline-flex items-center justify-center w-5 h-5 text-[10px] font-black text-white bg-red-500 border-2 border-white rounded-full shadow-sm">
                      {pendingOrdersCount}
                    </span>
                  )}
                </button>

                {/* Dropdown Menu (Glassmorphism) */}
                {isDropdownOpen && (
                  <div className="absolute right-0 mt-3 w-80 sm:w-96 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-xl rounded-2xl shadow-2xl border border-gray-100/80 dark:border-white/10 z-50 overflow-hidden transform origin-top-right transition-all animate-in fade-in zoom-in-95 duration-200">
                    <div className="flex justify-between items-center p-4 border-b border-gray-100 dark:border-white/10 bg-gray-50/50 dark:bg-white/5">
                      <h3 className="text-sm font-extrabold text-gray-900 dark:text-white tracking-tight">System Alerts</h3>
                      <button onClick={() => setIsDropdownOpen(false)} className="p-1 rounded-full hover:bg-gray-200 dark:hover:bg-white/10 transition-colors">
                        <X className="h-4 w-4 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white" />
                      </button>
                    </div>

                    <div className="max-h-96 overflow-y-auto custom-scrollbar p-2">
                      {recentOrders.length === 0 ? (
                        <div className="p-8 text-center text-sm font-medium text-gray-500 dark:text-gray-400">
                          <CheckCircle className="h-10 w-10 text-green-400 dark:text-green-500 mx-auto mb-3 opacity-50" />
                          No pending alerts right now.
                        </div>
                      ) : (
                        recentOrders.map((order) => (
                          <div
                            key={order._id}
                            onClick={() => { setIsDropdownOpen(false); navigate(`/bookings/${order._id}`) }}
                            className="p-3 mb-1 rounded-xl hover:bg-primary-50 dark:hover:bg-white/5 transition-colors cursor-pointer border border-transparent hover:border-primary-100 dark:hover:border-white/10 group"
                          >
                            <div className="flex justify-between items-start mb-1.5">
                              <span className="text-sm font-extrabold text-gray-900 dark:text-white group-hover:text-primary-700 dark:group-hover:text-primary-400 transition-colors">{order.bookingId}</span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-yellow-100 dark:bg-yellow-500/20 text-yellow-800 dark:text-yellow-400 uppercase tracking-wider shadow-sm">
                                Pending
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 dark:bg-blue-500"></span>
                                <span className="text-gray-900 dark:text-gray-200 font-medium truncate">{order.senderDetails?.name || 'Unknown'}</span>
                              </div>
                              <div className="text-xs text-gray-600 dark:text-gray-400 flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 rounded-full bg-green-400 dark:bg-green-500"></span>
                                <span className="text-gray-900 dark:text-gray-200 font-medium truncate">{order.receiverDetails?.name || 'Unknown'}</span>
                              </div>
                            </div>

                            <div className="mt-3 pt-2 border-t border-gray-100/50 flex justify-between items-center text-xs text-gray-500">
                              <span className="font-bold text-gray-700">₹{order.pricing?.totalAmount || 0}</span>
                              <span className="text-primary-600 font-extrabold text-[10px] uppercase tracking-wider flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                                View Details <span aria-hidden="true">&rarr;</span>
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="p-3 border-t border-gray-100 bg-gray-50/50">
                      <Link
                        to="/bookings"
                        onClick={() => setIsDropdownOpen(false)}
                        className="block w-full text-center py-2.5 text-sm font-bold text-primary-700 bg-primary-100 hover:bg-primary-200 rounded-xl transition-colors"
                      >
                        View All Pending Orders
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Page content */}
        <main className={`flex-1 relative ${location.pathname === "/invoice-builder" || location.pathname === "/quotation-builder" ? "" : "py-8"}`}>

          {/* Subtle background gradient blob for the whole app */}
          <div className="fixed top-0 left-0 w-full h-full overflow-hidden pointer-events-none -z-10">
            <div className="absolute top-0 right-1/4 w-96 h-96 bg-primary-200 rounded-full mix-blend-multiply filter blur-[128px] opacity-20"></div>
            <div className="absolute top-40 left-1/4 w-72 h-72 bg-blue-200 rounded-full mix-blend-multiply filter blur-[128px] opacity-20"></div>
          </div>

          <GeofenceGuard>
            {location.pathname === "/invoice-builder" || location.pathname === "/quotation-builder" ? (
              children
            ) : (
              <div className="px-4 sm:px-6 lg:px-8 max-w-[1600px] mx-auto">
                {children}
              </div>
            )}
          </GeofenceGuard>
        </main>
      </div>
    </div>
  )
}

export default Layout
