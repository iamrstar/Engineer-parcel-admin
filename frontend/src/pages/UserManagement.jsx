"use client"

import { useState, useEffect } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import axios from "axios"
import toast from "react-hot-toast"
import {
    Users,
    UserPlus,
    Search,
    Filter,
    Edit2,
    Trash2,
    UserCheck,
    UserX,
    X,
    Shield,
    Phone,
    Mail,
    Eye,
    ClipboardList,
    IndianRupee,
    Building,
    Plus,
    Trash,
    Download,
    Send,
    Receipt,
    Wallet,
    Briefcase,
    Info,
    Check,
    History,
    Clock,
    RefreshCw,
    CheckCheck,
    Globe,
    Building2,
    MapPin,
    Sparkles,
    Bike,
    Car,
    Fuel,
} from "lucide-react"

// Months list
const MONTHS_LIST = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
]

const YEARS_LIST = ["2024", "2025", "2026", "2027", "2028"]

// Helper to convert numbers to Indian Rupee Words
const numberToWordsIndian = (num) => {
    num = Math.round(Number(num) || 0);
    if (num <= 0) return "Zero";
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const convertLessThanOneThousand = (n) => {
        let str = '';
        if (n >= 100) {
            str += a[Math.floor(n / 100)] + ' Hundred ';
            n %= 100;
        }
        if (n > 0) {
            if (n < 20) {
                str += a[n] + ' ';
            } else {
                str += b[Math.floor(n / 10)] + ' ';
                if (n % 10 > 0) {
                    str += a[n % 10] + ' ';
                }
            }
        }
        return str.trim();
    };

    let result = '';
    const crore = Math.floor(num / 10000000);
    num %= 10000000;
    const lakh = Math.floor(num / 100000);
    num %= 100000;
    const thousand = Math.floor(num / 1000);
    num %= 1000;
    const remainder = num;

    if (crore > 0) result += convertLessThanOneThousand(crore) + ' Crore ';
    if (lakh > 0) result += convertLessThanOneThousand(lakh) + ' Lakh ';
    if (thousand > 0) result += convertLessThanOneThousand(thousand) + ' Thousand ';
    if (remainder > 0) result += convertLessThanOneThousand(remainder) + ' ';

    return result.trim();
};

const UserManagement = ({ defaultTab }) => {
    const navigate = useNavigate()
    const location = useLocation()
    const [users, setUsers] = useState([])
    const [performanceStats, setPerformanceStats] = useState([])
    const [loading, setLoading] = useState(true)
    const [searchTerm, setSearchTerm] = useState("")
    const [roleFilter, setRoleFilter] = useState("all")

    // Main Top Navigation: 'users' | 'history'
    const queryTab = new URLSearchParams(location.search).get("tab")
    const initialTab = (defaultTab === "history" || defaultTab === "payroll" || location.pathname === "/payroll" || location.pathname === "/salary" || queryTab === "history" || queryTab === "payroll") ? "history" : "users"
    const [activeMainTab, setActiveMainTab] = useState(initialTab)

    // Sync active tab when route or prop changes
    useEffect(() => {
        const qTab = new URLSearchParams(location.search).get("tab")
        if (defaultTab === "history" || defaultTab === "payroll" || location.pathname === "/payroll" || location.pathname === "/salary" || qTab === "history" || qTab === "payroll") {
            setActiveMainTab("history")
            fetchAllSalaryHistory()
        } else if (defaultTab === "users" || qTab === "users") {
            setActiveMainTab("users")
        }
    }, [defaultTab, location.pathname, location.search])

    // Salary Disbursement History State
    const [allSalaryHistory, setAllSalaryHistory] = useState([])
    const [loadingHistory, setLoadingHistory] = useState(false)
    const [historySearchTerm, setHistorySearchTerm] = useState("")
    const [historyMonthFilter, setHistoryMonthFilter] = useState("all")
    const [resendingEmailId, setResendingEmailId] = useState(null)
    const [viewingHistoricalSlip, setViewingHistoricalSlip] = useState(null)
    const [isSelectUserModalOpen, setIsSelectUserModalOpen] = useState(false)

    // Add/Edit User Modal State
    const [isModalOpen, setIsModalOpen] = useState(false)
    const [modalTab, setModalTab] = useState("general") // 'general' | 'salary'
    const [editingUser, setEditingUser] = useState(null)

    // Security Credentials Modal State
    const [viewingCredentials, setViewingCredentials] = useState(null)
    const [adminPasswordInput, setAdminPasswordInput] = useState("")
    const [isPasswordVerified, setIsPasswordVerified] = useState(false)

    // Form State for User
    const [formData, setFormData] = useState({
        name: "",
        username: "",
        phone: "",
        email: "",
        password: "",
        role: "staff",
        isActive: true,
        designation: "Operations Staff",
        department: "Operations",
        joiningDate: "",
        locationAccessMode: "offices_only", // "offices_only" | "pan_india" | "global"
        vehicleType: "", // "" | "two_wheeler" | "four_wheeler"
        fuelRatePerKm: 0,
        salaryDetails: {
            basicSalary: 0,
            hra: 0,
            conveyanceAllowance: 0,
            specialAllowance: 0,
            medicalAllowance: 0,
            pfDeduction: 0,
            tdsDeduction: 0,
            professionalTax: 0,
            otherDeductions: 0,
        },
        bankDetails: {
            bankName: "",
            accountNumber: "",
            ifscCode: "",
            panNumber: "",
            uanNumber: "",
        }
    })

    // ─── SALARY RELEASE & PAYSLIP MODAL STATE ───
    const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false)
    const [selectedSalaryUser, setSelectedSalaryUser] = useState(null)
    const [salaryTab, setSalaryTab] = useState("edit") // 'edit' | 'preview'
    const [payMonth, setPayMonth] = useState("November")
    const [payYear, setPayYear] = useState("2026")
    const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10))
    const [employeeIdInput, setEmployeeIdInput] = useState("")
    const [designationInput, setDesignationInput] = useState("")
    const [workingDays, setWorkingDays] = useState(30)
    const [paidDays, setPaidDays] = useState(30)
    const [lossOfPayDays, setLossOfPayDays] = useState(0)

    // Salary Structure inputs in modal
    const [baseSalary, setBaseSalary] = useState(0)
    const [allowancesList, setAllowancesList] = useState([])
    const [deductionsList, setDeductionsList] = useState([])
    const [remarksNote, setRemarksNote] = useState("")
    const [sendEmailChecked, setSendEmailChecked] = useState(true)
    const [updateDefaultChecked, setUpdateDefaultChecked] = useState(false)

    // Incentive Auto-Fetch from Orders state
    const [incentiveStartDate, setIncentiveStartDate] = useState("")
    const [incentiveEndDate, setIncentiveEndDate] = useState("")
    const [isFetchingIncentive, setIsFetchingIncentive] = useState(false)
    const [incentiveInfo, setIncentiveInfo] = useState(null)

    const [releasingSalary, setReleasingSalary] = useState(false)
    const [salaryHistory, setSalaryHistory] = useState([])
    const [lastReleasedSlip, setLastReleasedSlip] = useState(null)

    useEffect(() => {
        fetchUsers()
        fetchPerformanceStats()
        fetchAllSalaryHistory()
    }, [roleFilter])

    const fetchPerformanceStats = async () => {
        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/tasks/performance?timeframe=monthly`, {
                headers: { Authorization: `Bearer ${token}` }
            })
            setPerformanceStats(res.data)
        } catch (error) {
            console.error("Failed to fetch performance stats:", error)
        }
    }

    const fetchUsers = async () => {
        try {
            setLoading(true)
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const params = {}
            if (roleFilter !== "all") params.roles = roleFilter

            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/users`, {
                params,
                headers: { Authorization: `Bearer ${token}` }
            })
            setUsers(res.data)
        } catch (error) {
            toast.error("Failed to fetch users")
            console.error(error)
        } finally {
            setLoading(false)
        }
    }

    const fetchAllSalaryHistory = async (overrideSearch = null) => {
        try {
            setLoadingHistory(true)
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const params = {}
            if (historyMonthFilter !== "all") params.month = historyMonthFilter
            if (overrideSearch || historySearchTerm) params.search = overrideSearch || historySearchTerm

            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/salary/history`, {
                params,
                headers: { Authorization: `Bearer ${token}` }
            })
            setAllSalaryHistory(res.data)
        } catch (error) {
            console.error("Failed to fetch salary history:", error)
        } finally {
            setLoadingHistory(false)
        }
    }

    const handleResendSlipEmail = async (slipId) => {
        try {
            setResendingEmailId(slipId)
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/salary/slip/${slipId}/resend-email`, {}, {
                headers: { Authorization: `Bearer ${token}` }
            })
            toast.success(res.data.message || "Salary slip emailed successfully!")
            fetchAllSalaryHistory()
        } catch (error) {
            toast.error(error.response?.data?.message || "Failed to resend email")
        } finally {
            setResendingEmailId(null)
        }
    }

    const handleDeleteSlip = async (slipId) => {
        if (!window.confirm("Are you sure you want to delete this salary slip record?")) return
        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            await axios.delete(`${import.meta.env.VITE_API_URL}/api/salary/slip/${slipId}`, {
                headers: { Authorization: `Bearer ${token}` }
            })
            toast.success("Salary slip record deleted successfully")
            fetchAllSalaryHistory()
        } catch (error) {
            toast.error("Failed to delete salary slip")
        }
    }

    const handleOpenModal = (user = null) => {
        setModalTab("general")
        if (user) {
            setEditingUser(user)
            setFormData({
                name: user.name || "",
                username: user.username || "",
                phone: user.phone || "",
                email: user.email || "",
                password: "",
                role: user.role || "staff",
                isActive: typeof user.isActive !== "undefined" ? user.isActive : true,
                designation: user.designation || "Operations Staff",
                department: user.department || "Operations",
                joiningDate: user.joiningDate ? user.joiningDate.slice(0, 10) : "",
                locationAccessMode: user.locationAccessMode || "offices_only",
                vehicleType: user.vehicleType || "",
                fuelRatePerKm: Number(user.fuelRatePerKm) || 0,
                salaryDetails: {
                    basicSalary: user.salaryDetails?.basicSalary || 0,
                    hra: user.salaryDetails?.hra || 0,
                    conveyanceAllowance: user.salaryDetails?.conveyanceAllowance || 0,
                    specialAllowance: user.salaryDetails?.specialAllowance || 0,
                    medicalAllowance: user.salaryDetails?.medicalAllowance || 0,
                    pfDeduction: user.salaryDetails?.pfDeduction || 0,
                    tdsDeduction: user.salaryDetails?.tdsDeduction || 0,
                    professionalTax: user.salaryDetails?.professionalTax || 0,
                    otherDeductions: user.salaryDetails?.otherDeductions || 0,
                },
                bankDetails: {
                    bankName: user.bankDetails?.bankName || "",
                    accountNumber: user.bankDetails?.accountNumber || "",
                    ifscCode: user.bankDetails?.ifscCode || "",
                    panNumber: user.bankDetails?.panNumber || "",
                    uanNumber: user.bankDetails?.uanNumber || "",
                }
            })
        } else {
            setEditingUser(null)
            setFormData({
                name: "",
                username: "",
                phone: "",
                email: "",
                password: "",
                role: "staff",
                isActive: true,
                designation: "Operations Staff",
                department: "Operations",
                joiningDate: new Date().toISOString().slice(0, 10),
                locationAccessMode: "offices_only",
                vehicleType: "",
                fuelRatePerKm: 0,
                salaryDetails: {
                    basicSalary: 0,
                    hra: 0,
                    conveyanceAllowance: 0,
                    specialAllowance: 0,
                    medicalAllowance: 0,
                    pfDeduction: 0,
                    tdsDeduction: 0,
                    professionalTax: 0,
                    otherDeductions: 0,
                },
                bankDetails: {
                    bankName: "",
                    accountNumber: "",
                    ifscCode: "",
                    panNumber: "",
                    uanNumber: "",
                }
            })
        }
        setIsModalOpen(true)
    }

    const handleSubmit = async (e) => {
        e.preventDefault()
        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")

            if (!formData.name || !formData.username || (!editingUser && !formData.password)) {
                return toast.error("Please fill all required fields")
            }

            const url = editingUser
                ? `${import.meta.env.VITE_API_URL}/api/users/${editingUser._id}`
                : `${import.meta.env.VITE_API_URL}/api/users`

            const method = editingUser ? "put" : "post"

            const submissionData = {
                ...formData,
                fuelRatePerKm: Math.max(0, Number(formData.fuelRatePerKm) || 0),
            }
            if (editingUser && !submissionData.password) {
                delete submissionData.password
            }

            await axios[method](url, submissionData, {
                headers: { Authorization: `Bearer ${token}` }
            })

            toast.success(editingUser ? "User updated successfully" : "User created successfully")
            setIsModalOpen(false)
            fetchUsers()
        } catch (error) {
            toast.error(error.response?.data?.message || "Failed to save user")
            console.error(error)
        }
    }

    const handleDelete = async (userId) => {
        if (!window.confirm("Are you sure you want to delete this user?")) return
        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            await axios.delete(`${import.meta.env.VITE_API_URL}/api/users/${userId}`, {
                headers: { Authorization: `Bearer ${token}` }
            })
            toast.success("User deleted successfully")
            fetchUsers()
        } catch (error) {
            toast.error("Failed to delete user")
            console.error(error)
        }
    }

    const toggleStatus = async (user) => {
        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            await axios.put(`${import.meta.env.VITE_API_URL}/api/users/${user._id}`,
                { isActive: !user.isActive },
                { headers: { Authorization: `Bearer ${token}` } }
            )
            toast.success(`User ${user.isActive ? 'deactivated' : 'activated'} successfully`)
            fetchUsers()
        } catch (error) {
            toast.error("Failed to update status")
        }
    }

    const handleViewCredentials = (user) => {
        setViewingCredentials(user)
        setAdminPasswordInput("")
        setIsPasswordVerified(false)
    }

    const verifyAdminPassword = () => {
        if (adminPasswordInput === "admin@engineers123") {
            setIsPasswordVerified(true)
        } else {
            toast.error("Incorrect Admin Password")
        }
    }

    // ─── SALARY RELEASE OPEN HANDLER ───
    const handleOpenSalaryModal = async (user) => {
        setSelectedSalaryUser(user)
        setSalaryTab("edit")
        setLastReleasedSlip(null)

        const now = new Date()
        const currentMonthName = MONTHS_LIST[now.getMonth()]
        const currentYearStr = String(now.getFullYear())
        setPayMonth(currentMonthName)
        setPayYear(currentYearStr)
        setPaymentDate(now.toISOString().slice(0, 10))
        setEmployeeIdInput(user.username ? `EMP-${user.username.toUpperCase()}` : "EMP-001")
        setDesignationInput(user.designation || "Operations Staff")
        setWorkingDays(30)
        setPaidDays(30)
        setLossOfPayDays(0)
        setSendEmailChecked(!!user.email)
        setUpdateDefaultChecked(false)

        const defaultPeriod = `${currentMonthName} ${currentYearStr}`
        setRemarksNote(`Salary released for ${defaultPeriod}`)

        const s = user.salaryDetails || {}
        setBaseSalary(Number(s.basicSalary) || 0)

        const initialAllowances = []
        if (s.hra) initialAllowances.push({ id: "hra", name: "House Rent Allowance (HRA)", amount: Number(s.hra) })
        if (s.conveyanceAllowance) initialAllowances.push({ id: "conv", name: "Conveyance Allowance", amount: Number(s.conveyanceAllowance) })
        if (s.specialAllowance) initialAllowances.push({ id: "spec", name: "Special Allowance", amount: Number(s.specialAllowance) })
        if (s.medicalAllowance) initialAllowances.push({ id: "med", name: "Medical Allowance", amount: Number(s.medicalAllowance) })
        setAllowancesList(initialAllowances)

        const initialDeductions = [
            { id: "pf", name: "Provident Fund (PF)", amount: Number(s.pfDeduction) || 0 },
            { id: "pt", name: "Professional Tax (PT)", amount: Number(s.professionalTax) || 0 },
            { id: "tds", name: "TDS / Income Tax", amount: Number(s.tdsDeduction) || 0 },
            { id: "lop", name: "Unpaid Leave (LOP)", amount: 0 },
        ]
        setDeductionsList(initialDeductions)

        // Initialize default incentive date window: 1st of current month to last day of month
        const pad = (n) => String(n).padStart(2, "0")
        const curM = now.getMonth()
        const curY = now.getFullYear()
        const defaultStart = `${curY}-${pad(curM + 1)}-01`
        const lastD = new Date(curY, curM + 1, 0).getDate()
        const defaultEnd = `${curY}-${pad(curM + 1)}-${pad(lastD)}`
        setIncentiveStartDate(defaultStart)
        setIncentiveEndDate(defaultEnd)
        setIncentiveInfo(null)

        setIsSalaryModalOpen(true)

        // Auto-fetch incentive from Incentive Report for this user
        fetchUserIncentive(user, defaultStart, defaultEnd, true, currentMonthName, currentYearStr)

        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/salary/user/${user._id}`, {
                headers: { Authorization: `Bearer ${token}` }
            })
            if (res.data?.recentSlips) {
                setSalaryHistory(res.data.recentSlips)
            }
        } catch (e) {
            console.error("Failed to load user salary history:", e)
        }
    }

    // Auto-fetch incentive from Incentive Report for selected user & date window
    const fetchUserIncentive = async (user, startStr, endStr, autoApply = true, monthLabel = payMonth, yearLabel = payYear) => {
        if (!user) return
        try {
            setIsFetchingIncentive(true)
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const params = {}
            if (startStr && endStr) {
                params.startDate = startStr
                params.endDate = endStr
            } else {
                params.month = monthLabel
                params.year = yearLabel
            }

            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/salary/user/${user._id}/incentive`, {
                headers: { Authorization: `Bearer ${token}` },
                params
            })

            if (res.data?.success) {
                const {
                    totalIncentive,
                    unredeemedPeriodIncentive = 0,
                    salaryAddonAmount = 0,
                    salaryAddonCount = 0,
                    salaryAddonRedemptions = [],
                    availableWalletBalance = 0,
                    pendingWalletPoints = 0,
                    requestedRedemptionPoints = 0,
                    redeemedPaidPoints = 0,
                    orderCount,
                    startDate,
                    endDate,
                    riderFuelIncentive = 0,
                    riderFuelKm = 0,
                    riderFuelLogsCount = 0,
                    riderFuelPendingKm = 0,
                    riderFuelPendingAmount = 0,
                    vehicleType = "",
                    fuelRatePerKm = 0,
                } = res.data
                setIncentiveStartDate(startDate)
                setIncentiveEndDate(endDate)
                setIncentiveInfo({
                    totalIncentive,
                    unredeemedPeriodIncentive,
                    salaryAddonAmount,
                    salaryAddonCount,
                    salaryAddonRedemptions,
                    availableWalletBalance,
                    pendingWalletPoints,
                    requestedRedemptionPoints,
                    redeemedPaidPoints,
                    orderCount,
                    startDate,
                    endDate,
                    riderFuelIncentive,
                    riderFuelKm,
                    riderFuelLogsCount,
                    riderFuelPendingKm,
                    riderFuelPendingAmount,
                    vehicleType,
                    fuelRatePerKm,
                })

                if (autoApply) {
                    const effectiveOrderIncentive = salaryAddonAmount > 0 ? 0 : unredeemedPeriodIncentive

                    setAllowancesList(prev => {
                        let next = [...prev]

                        // 1. EP Wallet Salary Add-on Redemptions (Auto-fetched from staff Salary Add-on requests)
                        const existingAddonIdx = next.findIndex(a => a.id === "wallet_salary_addon")
                        if (salaryAddonAmount > 0) {
                            const addonItem = {
                                id: "wallet_salary_addon",
                                name: `EP Wallet Redemption (Salary Add-on${salaryAddonCount > 1 ? ` · ${salaryAddonCount} reqs` : ""})`,
                                amount: salaryAddonAmount
                            }
                            if (existingAddonIdx !== -1) {
                                next[existingAddonIdx] = addonItem
                            } else {
                                next.push(addonItem)
                            }
                        } else if (existingAddonIdx !== -1) {
                            next.splice(existingAddonIdx, 1)
                        }

                        // 2. Order EP Points Incentive line (avoid double-counting when Salary Add-on or Wallet payout already covers points)
                        const existingOrderIdx = next.findIndex(a => a.id === "incentive_orders" || (a.name.toLowerCase().includes("incentive") && !a.name.toLowerCase().includes("fuel") && a.id !== "wallet_salary_addon"))
                        const incentiveItem = {
                            id: "incentive_orders",
                            name: `Incentive (${monthLabel} Orders)`,
                            amount: effectiveOrderIncentive
                        }
                        if (existingOrderIdx !== -1) {
                            if (effectiveOrderIncentive > 0) {
                                next[existingOrderIdx] = incentiveItem
                            } else if (next[existingOrderIdx].id === "incentive_orders") {
                                next.splice(existingOrderIdx, 1)
                            }
                        } else if (effectiveOrderIncentive > 0) {
                            next.push(incentiveItem)
                        }

                        // 3. Rider Fuel KM Incentive line (Auto-calculated from approved Start/End KM logs)
                        const existingFuelIdx = next.findIndex(a => a.id === "fuel_incentive_km" || a.name.toLowerCase().includes("fuel"))
                        const fuelItem = {
                            id: "fuel_incentive_km",
                            name: `Fuel Incentive (${riderFuelKm} km @ ₹${fuelRatePerKm}/km)`,
                            amount: riderFuelIncentive
                        }
                        if (existingFuelIdx !== -1) {
                            next[existingFuelIdx] = fuelItem
                        } else if (riderFuelIncentive > 0) {
                            next.push(fuelItem)
                        }

                        return next
                    })
                    if (salaryAddonAmount > 0 || effectiveOrderIncentive > 0 || riderFuelIncentive > 0) {
                        const parts = []
                        if (salaryAddonAmount > 0) parts.push(`₹${salaryAddonAmount.toLocaleString('en-IN')} Salary Add-on (${salaryAddonCount} wallet req)`)
                        if (effectiveOrderIncentive > 0) parts.push(`₹${effectiveOrderIncentive.toLocaleString('en-IN')} incentive (${orderCount} orders)`)
                        if (riderFuelIncentive > 0) parts.push(`₹${riderFuelIncentive.toLocaleString('en-IN')} fuel (${riderFuelKm} km)`)
                        toast.success(`⚡ Auto-fetched ${parts.join(" + ")}!`)
                    }
                }
            }
        } catch (e) {
            console.error("Failed to fetch user incentive:", e)
        } finally {
            setIsFetchingIncentive(false)
        }
    }

    // Quick set billing/payroll cycle presets
    const applyIncentiveCycle = (cycleType) => {
        if (!selectedSalaryUser) return
        const pad = (n) => String(n).padStart(2, "0")
        const monthIdx = MONTHS_LIST.indexOf(payMonth)
        const yearNum = Number(payYear)

        let startStr = ""
        let endStr = ""

        if (cycleType === "full_month") {
            // 1st of month to last day of month (e.g., 01 Nov to 30 Nov)
            startStr = `${yearNum}-${pad(monthIdx + 1)}-01`
            const lastD = new Date(yearNum, monthIdx + 1, 0).getDate()
            endStr = `${yearNum}-${pad(monthIdx + 1)}-${pad(lastD)}`
        } else if (cycleType === "21_to_20") {
            // 21st of previous month to 20th of current month
            const prevMonthDate = new Date(yearNum, monthIdx - 1, 21)
            startStr = `${prevMonthDate.getFullYear()}-${pad(prevMonthDate.getMonth() + 1)}-21`
            endStr = `${yearNum}-${pad(monthIdx + 1)}-20`
        } else if (cycleType === "26_to_25") {
            // 26th of previous month to 25th of current month
            const prevMonthDate = new Date(yearNum, monthIdx - 1, 26)
            startStr = `${prevMonthDate.getFullYear()}-${pad(prevMonthDate.getMonth() + 1)}-26`
            endStr = `${yearNum}-${pad(monthIdx + 1)}-25`
        }

        setIncentiveStartDate(startStr)
        setIncentiveEndDate(endStr)
        fetchUserIncentive(selectedSalaryUser, startStr, endStr, true, payMonth, payYear)
    }

    // Quick Add Allowance Chip
    const handleQuickAddAllowance = (name) => {
        const exists = allowancesList.some(a => a.name.toLowerCase() === name.toLowerCase())
        if (exists) {
            toast.error(`${name} is already in the allowances list`)
            return
        }
        setAllowancesList([
            ...allowancesList,
            { id: "chip_" + Date.now(), name, amount: 0 }
        ])
    }

    // Quick Add Deduction Chip
    const handleQuickAddDeduction = (name) => {
        const exists = deductionsList.some(d => d.name.toLowerCase() === name.toLowerCase())
        if (exists) {
            toast.error(`${name} is already in the deductions list`)
            return
        }
        setDeductionsList([
            ...deductionsList,
            { id: "chip_" + Date.now(), name, amount: 0 }
        ])
    }

    // Calculations
    const totalAllowances = allowancesList.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
    const grossEarnings = Number(baseSalary || 0) + totalAllowances
    const totalDeductions = deductionsList.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
    const netPay = Math.max(0, grossEarnings - totalDeductions)
    const netPayInWords = numberToWordsIndian(netPay)
    const payPeriodText = `${payMonth} ${payYear}`
    const monthYyyyMm = `${payYear}-${String(MONTHS_LIST.indexOf(payMonth) + 1).padStart(2, "0")}`

    const fullEarningsArray = [
        { name: "Basic / Base Salary", amount: Number(baseSalary) || 0 },
        ...allowancesList.map(a => ({ name: a.name, amount: Number(a.amount) || 0 }))
    ]

    // Release & Email Action
    const handleReleaseSalary = async (sendEmail = true) => {
        if (!selectedSalaryUser) return
        try {
            setReleasingSalary(true)
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")

            const includedSalaryAddon = allowancesList.some(
                (a) => a.id === "wallet_salary_addon" && Number(a.amount) > 0
            )
            const salaryAddonRedemptionIds = includedSalaryAddon
                ? (incentiveInfo?.salaryAddonRedemptions || []).map((r) => r._id)
                : []

            const payload = {
                userId: selectedSalaryUser._id,
                employeeId: employeeIdInput || selectedSalaryUser.username,
                month: monthYyyyMm,
                payPeriod: payPeriodText,
                payDate: paymentDate,
                workingDays: Number(workingDays) || 30,
                paidDays: Number(paidDays) || 30,
                lossOfPayDays: Number(lossOfPayDays) || 0,
                earnings: fullEarningsArray,
                deductions: deductionsList.map(d => ({ name: d.name, amount: Number(d.amount) || 0 })),
                notes: remarksNote,
                sendEmail: sendEmail && sendEmailChecked,
                designation: designationInput,
                department: selectedSalaryUser.department,
                bankDetails: selectedSalaryUser.bankDetails,
                updateUserDefault: updateDefaultChecked,
                baseSalary: Number(baseSalary) || 0,
                salaryAddonRedemptionIds,
            }

            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/salary/release`, payload, {
                headers: { Authorization: `Bearer ${token}` }
            })

            setLastReleasedSlip(res.data.slip)
            toast.success(
                res.data.settledRedemptionsCount > 0
                    ? `${res.data.message || "Salary released!"} (${res.data.settledRedemptionsCount} Salary Add-on request marked Paid)`
                    : (res.data.message || "Salary released successfully!")
            )

            const historyRes = await axios.get(`${import.meta.env.VITE_API_URL}/api/salary/user/${selectedSalaryUser._id}`, {
                headers: { Authorization: `Bearer ${token}` }
            })
            if (historyRes.data?.recentSlips) {
                setSalaryHistory(historyRes.data.recentSlips)
            }

            if (res.data.settledRedemptionsCount > 0) {
                fetchUserIncentive(selectedSalaryUser, incentiveStartDate, incentiveEndDate, false, payMonth, payYear)
            }

            fetchAllSalaryHistory()
            fetchUsers()
            setSalaryTab("preview")
        } catch (error) {
            console.error("Release salary failed:", error)
            toast.error(error.response?.data?.message || "Failed to release salary")
        } finally {
            setReleasingSalary(false)
        }
    }

    const handleDownloadPdf = async (slipId) => {
        const targetId = slipId || lastReleasedSlip?._id
        if (!targetId) {
            await handleReleaseSalary(false)
            return
        }
        try {
            const token = localStorage.getItem("adminToken") || localStorage.getItem("token")
            const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/salary/slip/${targetId}/pdf`, {
                headers: { Authorization: `Bearer ${token}` },
                responseType: "blob",
            })
            const blob = new Blob([response.data], { type: "application/pdf" })
            const url = window.URL.createObjectURL(blob)
            const a = document.createElement("a")
            a.href = url
            a.download = `SalarySlip_${selectedSalaryUser?.name?.replace(/ /g, "_")}_${payPeriodText?.replace(/ /g, "_")}.pdf`
            document.body.appendChild(a)
            a.click()
            document.body.removeChild(a)
            window.URL.revokeObjectURL(url)
            toast.success("Salary Statement PDF downloaded!")
        } catch (error) {
            console.error("Download error:", error)
            toast.error("Failed to download PDF")
        }
    }

    const filteredUsers = users.filter(user =>
        user.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.phone?.includes(searchTerm) ||
        user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.designation?.toLowerCase().includes(searchTerm.toLowerCase())
    )

    const filteredHistory = allSalaryHistory.filter(slip => {
        const matchesSearch = !historySearchTerm ||
            slip.employeeName?.toLowerCase().includes(historySearchTerm.toLowerCase()) ||
            slip.employeeEmail?.toLowerCase().includes(historySearchTerm.toLowerCase()) ||
            slip.slipNumber?.toLowerCase().includes(historySearchTerm.toLowerCase()) ||
            slip.designation?.toLowerCase().includes(historySearchTerm.toLowerCase())

        const matchesMonth = historyMonthFilter === "all" || slip.month === historyMonthFilter
        return matchesSearch && matchesMonth
    })

    const totalDisbursedAmount = allSalaryHistory.reduce((sum, s) => sum + (Number(s.netPay) || 0), 0)
    const emailedCount = allSalaryHistory.filter(s => s.emailSent).length

    const getRoleBadge = (role) => {
        const roles = {
            admin: "bg-red-50 text-red-700 border-red-200",
            agent: "bg-blue-50 text-blue-700 border-blue-200",
            rider: "bg-green-50 text-green-700 border-green-200",
            staff: "bg-purple-50 text-purple-700 border-purple-200",
        }
        return roles[role] || "bg-gray-50 text-gray-700 border-gray-200"
    }

    return (
        <div className="container mx-auto px-4 py-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
                        <Users className="h-8 w-8 text-primary-600" />
                        Employee & Payroll Management
                    </h1>
                    <p className="text-gray-500 mt-1">Manage staff credentials, salary structure, PF/TDS, release payslips and inspect disbursement history</p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setIsSelectUserModalOpen(true)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-bold transition-all shadow-lg shadow-emerald-200 flex items-center gap-2 w-fit text-sm"
                    >
                        <IndianRupee className="h-4 w-4" />
                        Release Salary
                    </button>
                    <button
                        onClick={() => handleOpenModal()}
                        className="bg-primary-600 hover:bg-primary-700 text-white px-5 py-2.5 rounded-xl font-medium transition-all shadow-lg shadow-primary-200 flex items-center gap-2 w-fit text-sm"
                    >
                        <UserPlus className="h-4 w-4" />
                        Add New User / Staff
                    </button>
                </div>
            </div>

            {/* ─── PRIMARY SECTION SWITCHER (Users Directory vs Salary Disbursement History) ─── */}
            <div className="flex items-center gap-2 bg-gray-100 p-1.5 rounded-2xl border border-gray-200 w-fit mb-6 shadow-2xs">
                <button
                    onClick={() => setActiveMainTab("users")}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${activeMainTab === "users" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-800"}`}
                >
                    <Users className="h-4 w-4" />
                    <span>Staff Directory ({users.length})</span>
                </button>
                <button
                    onClick={() => {
                        setActiveMainTab("history");
                        fetchAllSalaryHistory();
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${activeMainTab === "history" ? "bg-emerald-600 text-white shadow-sm" : "text-gray-500 hover:text-gray-800"}`}
                >
                    <History className="h-4 w-4" />
                    <span>Salary History & Statements ({allSalaryHistory.length})</span>
                </button>
            </div>

            {/* ══════════════════════════════════════════════════════════════════════
                VIEW 1: STAFF DIRECTORY TABLE
            ══════════════════════════════════════════════════════════════════════ */}
            {activeMainTab === "users" ? (
                <>
                    {/* Control Bar */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 mb-6 flex flex-col md:flex-row gap-4">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-5 w-5" />
                            <input
                                type="text"
                                placeholder="Search by name, username, designation, phone, or email..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-primary-500 text-sm"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <Filter className="h-5 w-5 text-gray-400" />
                            <select
                                value={roleFilter}
                                onChange={(e) => setRoleFilter(e.target.value)}
                                className="bg-gray-50 border-none rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary-500"
                            >
                                <option value="all">All Roles</option>
                                <option value="staff">Staff</option>
                                <option value="agent">Agents</option>
                                <option value="rider">Riders</option>
                                <option value="admin">Admins</option>
                            </select>
                        </div>
                    </div>

                    {/* Users Table */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        {loading ? (
                            <div className="flex flex-col items-center justify-center h-64 gap-4">
                                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
                                <p className="text-gray-500 font-medium">Loading user and payroll records...</p>
                            </div>
                        ) : filteredUsers.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-64 text-gray-500">
                                <Users className="h-12 w-12 mb-4 opacity-20" />
                                <p className="text-lg">No users found</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-gray-100">
                                    <thead className="bg-gray-50/70 text-left">
                                        <tr>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Employee / User</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Designation & Dept</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Role</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Status</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Payroll Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {filteredUsers.map((user) => {
                                            const basic = Number(user.salaryDetails?.basicSalary) || 0
                                            const pf = Number(user.salaryDetails?.pfDeduction) || 0
                                            const pt = Number(user.salaryDetails?.professionalTax) || 0

                                            return (
                                                <tr key={user._id} className="hover:bg-gray-50/60 transition-colors group">
                                                    <td className="px-6 py-4 whitespace-nowrap">
                                                        <div className="flex items-center">
                                                            <div className="h-10 w-10 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-bold text-sm">
                                                                {user.name?.charAt(0).toUpperCase()}
                                                            </div>
                                                            <div className="ml-4">
                                                                <div className="text-sm font-semibold text-gray-900">{user.name}</div>
                                                                <div className="text-xs text-gray-500 flex items-center gap-1">
                                                                    <Shield className="h-3 w-3" /> @{user.username}
                                                                </div>
                                                                {user.email && (
                                                                    <div className="text-[11px] text-gray-400 flex items-center gap-1 mt-0.5">
                                                                        <Mail className="h-3 w-3" /> {user.email}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap">
                                                        <div className="text-sm font-medium text-gray-900 flex items-center gap-1.5">
                                                            <Briefcase className="h-3.5 w-3.5 text-gray-400" />
                                                            {user.designation || "Staff Member"}
                                                        </div>
                                                        <div className="text-xs text-gray-500">
                                                            Dept: <span className="font-medium text-gray-700">{user.department || "Operations"}</span>
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap">
                                                        <span className={`px-2.5 py-1 text-xs font-bold rounded-lg uppercase tracking-wider border ${getRoleBadge(user.role)}`}>
                                                            {user.role}
                                                        </span>
                                                        {(user.role === "rider" || user.vehicleType || Number(user.fuelRatePerKm) > 0) && (
                                                            <div className="mt-1">
                                                                {user.vehicleType ? (
                                                                    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                                                        user.vehicleType === "four_wheeler"
                                                                            ? "text-indigo-700 bg-indigo-50 border-indigo-200"
                                                                            : "text-teal-700 bg-teal-50 border-teal-200"
                                                                    }`}>
                                                                        {user.vehicleType === "four_wheeler" ? <Car className="h-2.5 w-2.5" /> : <Bike className="h-2.5 w-2.5" />}
                                                                        {user.vehicleType === "four_wheeler" ? "4-Wheeler" : "2-Wheeler"}
                                                                        {" · "}₹{Number(user.fuelRatePerKm) || 0}/km
                                                                    </span>
                                                                ) : (
                                                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                                                        <Fuel className="h-2.5 w-2.5" />
                                                                        {Number(user.fuelRatePerKm) > 0 ? `₹${Number(user.fuelRatePerKm)}/km` : "Vehicle / Rate not set"}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                        <div className="mt-1">
                                                            {user.role === "admin" ? (
                                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                                                                    <Globe className="h-2.5 w-2.5" /> Global (Admin)
                                                                </span>
                                                            ) : user.locationAccessMode === "global" ? (
                                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-600 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                                                                    <Globe className="h-2.5 w-2.5" /> Global Remote
                                                                </span>
                                                            ) : user.locationAccessMode === "pan_india" ? (
                                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                                                                    🇮🇳 Pan-India
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                                                    <Building2 className="h-2.5 w-2.5" /> Offices Only
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap">
                                                        <button
                                                            onClick={() => toggleStatus(user)}
                                                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${user.isActive
                                                                ? "bg-green-50 text-green-700 hover:bg-green-100"
                                                                : "bg-red-50 text-red-700 hover:bg-red-100"
                                                                }`}
                                                        >
                                                            {user.isActive ? <UserCheck className="h-3 w-3" /> : <UserX className="h-3 w-3" />}
                                                            {user.isActive ? 'Active' : 'Inactive'}
                                                        </button>
                                                    </td>
                                                    <td className="px-6 py-4 whitespace-nowrap text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            {/* ⭐ RELEASE SALARY ACTION BUTTON */}
                                                            <button
                                                                onClick={() => handleOpenSalaryModal(user)}
                                                                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all hover:scale-[1.02]"
                                                                title="Release Monthly Salary Statement"
                                                            >
                                                                <IndianRupee className="h-3.5 w-3.5" />
                                                                <span>Release Salary</span>
                                                            </button>

                                                            {/* View user's past slips in history */}
                                                            <button
                                                                onClick={() => {
                                                                    setActiveMainTab("history");
                                                                    setHistorySearchTerm(user.name);
                                                                    fetchAllSalaryHistory(user.name);
                                                                }}
                                                                className="p-1.5 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all"
                                                                title="View Past Salary Slips History"
                                                            >
                                                                <History className="h-4 w-4" />
                                                            </button>

                                                            <button
                                                                onClick={() => navigate(`/tracking-tasks?userId=${user._id}`)}
                                                                className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-all"
                                                                title="Assign Task"
                                                            >
                                                                <ClipboardList className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleViewCredentials(user)}
                                                                className="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-all"
                                                                title="View Credentials"
                                                            >
                                                                <Eye className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleOpenModal(user)}
                                                                className="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-all"
                                                                title="Edit User Profile"
                                                            >
                                                                <Edit2 className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleDelete(user._id)}
                                                                className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                                                                title="Delete User"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </>
            ) : (
                /* ══════════════════════════════════════════════════════════════════════
                    VIEW 2: SALARY DISBURSEMENT HISTORY & STATEMENTS
                ══════════════════════════════════════════════════════════════════════ */
                <div className="space-y-6">

                    {/* Summary KPI Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center justify-between">
                            <div>
                                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Total Net Salary Disbursed</span>
                                <div className="text-2xl font-black text-emerald-700 mt-1">₹ {totalDisbursedAmount.toLocaleString("en-IN")}</div>
                            </div>
                            <div className="h-12 w-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                                <IndianRupee className="h-6 w-6" />
                            </div>
                        </div>

                        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center justify-between">
                            <div>
                                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Total Payslips Released</span>
                                <div className="text-2xl font-black text-slate-900 mt-1">{allSalaryHistory.length} Slips</div>
                            </div>
                            <div className="h-12 w-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                                <Receipt className="h-6 w-6" />
                            </div>
                        </div>

                        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm flex items-center justify-between">
                            <div>
                                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block">Emailed to Employees</span>
                                <div className="text-2xl font-black text-indigo-700 mt-1">{emailedCount} Delivered</div>
                            </div>
                            <div className="h-12 w-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                                <Mail className="h-6 w-6" />
                            </div>
                        </div>
                    </div>

                    {/* History Filters & Controls */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 flex flex-col md:flex-row gap-4">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 h-5 w-5" />
                            <input
                                type="text"
                                placeholder="Search past slips by employee name, slip ID, email or designation..."
                                value={historySearchTerm}
                                onChange={(e) => setHistorySearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border-none rounded-xl focus:ring-2 focus:ring-emerald-500 text-sm"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <Filter className="h-5 w-5 text-gray-400" />
                            <input
                                type="month"
                                value={historyMonthFilter === "all" ? "" : historyMonthFilter}
                                onChange={(e) => setHistoryMonthFilter(e.target.value || "all")}
                                className="bg-gray-50 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-emerald-500 font-medium"
                                placeholder="Filter Month"
                            />
                            {historyMonthFilter !== "all" && (
                                <button
                                    onClick={() => setHistoryMonthFilter("all")}
                                    className="px-2.5 py-1 text-xs text-gray-500 hover:text-gray-800 bg-gray-100 rounded-lg"
                                >
                                    Clear Month
                                </button>
                            )}
                            <button
                                onClick={() => fetchAllSalaryHistory()}
                                className="p-2.5 bg-gray-50 hover:bg-gray-100 text-gray-600 rounded-xl transition-all"
                                title="Refresh History"
                            >
                                <RefreshCw className={`h-4 w-4 ${loadingHistory ? 'animate-spin' : ''}`} />
                            </button>
                        </div>
                    </div>

                    {/* History Table */}
                    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
                        {loadingHistory ? (
                            <div className="flex flex-col items-center justify-center h-64 gap-4">
                                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
                                <p className="text-gray-500 font-medium">Fetching salary disbursement history...</p>
                            </div>
                        ) : filteredHistory.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-64 text-gray-500">
                                <History className="h-12 w-12 mb-3 opacity-20" />
                                <p className="text-base font-semibold text-gray-700">No salary slips found</p>
                                <p className="text-xs text-gray-400 mt-1">Once you click &quot;Release Salary&quot; for any staff member, their record will appear here.</p>
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-gray-100">
                                    <thead className="bg-gray-50/70 text-left">
                                        <tr>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Slip ID</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Employee</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Pay Period</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Gross (₹)</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Deductions (₹)</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Net Take-Home</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider">Dispatched</th>
                                            <th className="px-6 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wider text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {filteredHistory.map((slip) => (
                                            <tr key={slip._id} className="hover:bg-gray-50/60 transition-colors">
                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
                                                        {slip.slipNumber}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    <div className="text-sm font-bold text-gray-900">{slip.employeeName}</div>
                                                    <div className="text-xs text-gray-500">{slip.designation || "Staff"}</div>
                                                    {slip.employeeEmail && (
                                                        <div className="text-[11px] text-gray-400 truncate max-w-[180px]">{slip.employeeEmail}</div>
                                                    )}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    <span className="text-xs font-bold text-primary-700 bg-primary-50 px-2.5 py-1 rounded-lg">
                                                        {slip.payPeriod}
                                                    </span>
                                                    <div className="text-[10px] text-gray-400 mt-1">
                                                        {new Date(slip.payDate || slip.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-xs font-semibold text-gray-800 font-mono">
                                                    ₹{Number(slip.grossEarnings || 0).toLocaleString("en-IN")}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-xs font-semibold text-rose-600 font-mono">
                                                    -₹{Number(slip.totalDeductions || 0).toLocaleString("en-IN")}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    <div className="text-sm font-extrabold text-emerald-700 font-mono">
                                                        ₹{Number(slip.netPay || 0).toLocaleString("en-IN")}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap">
                                                    {slip.emailSent ? (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                                                            <CheckCheck className="h-3 w-3" />
                                                            Emailed
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200">
                                                            Released
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-6 py-4 whitespace-nowrap text-right">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        {/* Preview Slip */}
                                                        <button
                                                            onClick={() => setViewingHistoricalSlip(slip)}
                                                            className="p-1.5 text-gray-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-all"
                                                            title="View Payslip Statement"
                                                        >
                                                            <Eye className="h-4 w-4" />
                                                        </button>

                                                        {/* Download PDF */}
                                                        <button
                                                            onClick={() => handleDownloadPdf(slip._id)}
                                                            className="p-1.5 text-gray-500 hover:text-primary-700 hover:bg-primary-50 rounded-lg transition-all"
                                                            title="Download Official PDF"
                                                        >
                                                            <Download className="h-4 w-4" />
                                                        </button>

                                                        {/* Resend Email */}
                                                        <button
                                                            disabled={resendingEmailId === slip._id}
                                                            onClick={() => handleResendSlipEmail(slip._id)}
                                                            className="p-1.5 text-gray-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-all disabled:opacity-50"
                                                            title="Re-send Email to Employee"
                                                        >
                                                            {resendingEmailId === slip._id ? (
                                                                <div className="h-4 w-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                                                            ) : (
                                                                <Send className="h-4 w-4" />
                                                            )}
                                                        </button>

                                                        {/* Delete Slip */}
                                                        <button
                                                            onClick={() => handleDeleteSlip(slip._id)}
                                                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                                                            title="Delete Record"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                ⭐ HISTORICAL SLIP FULL-SCREEN PREVIEW MODAL
            ══════════════════════════════════════════════════════════════════════ */}
            {viewingHistoricalSlip && (
                <div className="fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-4">
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setViewingHistoricalSlip(null)} />
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col relative z-10 overflow-hidden transform transition-all animate-in zoom-in duration-200">
                        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
                            <div>
                                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                    <Receipt className="h-4 w-4 text-emerald-400" />
                                    Payslip Statement &bull; {viewingHistoricalSlip.slipNumber}
                                </h3>
                                <p className="text-xs text-slate-400 mt-0.5">
                                    {viewingHistoricalSlip.employeeName} &bull; {viewingHistoricalSlip.payPeriod}
                                </p>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => handleDownloadPdf(viewingHistoricalSlip._id)}
                                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Download PDF
                                </button>
                                <button
                                    onClick={() => setViewingHistoricalSlip(null)}
                                    className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-all"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                        </div>

                        {/* Statement Paper Rendering */}
                        <div className="p-6 overflow-y-auto flex-1 bg-slate-50">
                            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-7 text-slate-800 font-sans text-xs max-w-2xl mx-auto">
                                <div className="flex items-start justify-between border-b border-slate-200 pb-5 mb-5">
                                    <div>
                                        <div className="h-10 mb-2 flex items-center">
                                            <img
                                                src="/company-logo.jpg"
                                                alt="Engineers Parcel"
                                                className="h-10 w-auto object-contain"
                                                onError={(e) => { e.target.src = "/logo.png" }}
                                            />
                                        </div>
                                        <h2 className="text-xs font-bold text-slate-900 tracking-tight">
                                            SRQ Engineers Parcel and Haul Private Limited
                                        </h2>
                                        <p className="text-[10px] text-slate-500 mt-0.5">
                                            IIT (ISM) Dhanbad - 826004, Jharkhand, India &bull; CIN: U63090JH2023PTC021234
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <span className="inline-block text-[10px] font-bold uppercase tracking-widest bg-cyan-50 text-cyan-700 px-3 py-1 rounded-full border border-cyan-200/80 mb-2">
                                            CONFIDENTIAL PAYSLIP
                                        </span>
                                        <div className="text-lg font-black text-slate-900 uppercase">
                                            {viewingHistoricalSlip.payPeriod}
                                        </div>
                                        <div className="text-[11px] text-slate-500 mt-0.5">
                                            Pay Date: {new Date(viewingHistoricalSlip.payDate || viewingHistoricalSlip.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                                        </div>
                                    </div>
                                </div>

                                <div className="border border-slate-200 rounded-xl bg-slate-50/50 p-4 mb-3 text-[11px] grid grid-cols-2 sm:grid-cols-4 gap-y-3.5 gap-x-4">
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">EMPLOYEE NAME</div>
                                        <div className="font-bold text-slate-900 mt-0.5 text-xs">{viewingHistoricalSlip.employeeName}</div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">EMPLOYEE ID</div>
                                        <div className="font-bold text-primary-600 mt-0.5">{viewingHistoricalSlip.employeeId || viewingHistoricalSlip.slipNumber}</div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">DESIGNATION</div>
                                        <div className="font-bold text-slate-900 mt-0.5">{viewingHistoricalSlip.designation}</div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">PAYMENT METHOD</div>
                                        <div className="font-semibold text-slate-800 mt-0.5">Direct Bank Transfer / NEFT</div>
                                    </div>

                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">EMAIL ADDRESS</div>
                                        <div className="text-slate-600 mt-0.5 truncate">{viewingHistoricalSlip.employeeEmail || "N/A"}</div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">MOBILE CONTACT</div>
                                        <div className="text-slate-800 mt-0.5">{viewingHistoricalSlip.employeePhone || "N/A"}</div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">PAY PERIOD</div>
                                        <div className="font-medium text-slate-800 mt-0.5">{viewingHistoricalSlip.payPeriod}</div>
                                    </div>
                                    <div>
                                        <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">STATUS</div>
                                        <div className="font-bold text-emerald-600 mt-0.5 flex items-center gap-1.5">
                                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                                            {viewingHistoricalSlip.emailSent ? "Verified & Emailed" : "Released"}
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-slate-100/70 border border-slate-200/80 rounded-xl px-4 py-2 mb-5 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
                                    <span>Total Days: <strong className="text-slate-900">{viewingHistoricalSlip.workingDays || 30}</strong></span>
                                    <span>Paid Days: <strong className="text-slate-900">{viewingHistoricalSlip.paidDays || 30}</strong></span>
                                    <span>Loss of Pay: <strong className="text-slate-900">{viewingHistoricalSlip.lossOfPayDays || 0}</strong></span>
                                    <span>Bank: <strong className="text-slate-900">{viewingHistoricalSlip.bankDetails?.bankName || "SBI"}</strong></span>
                                </div>

                                <div className="border border-slate-200 rounded-xl overflow-hidden mb-5">
                                    <div className="grid grid-cols-2 bg-slate-900 text-white font-bold text-[11px] uppercase tracking-wider px-5 py-3">
                                        <div className="flex justify-between pr-4"><span>EARNINGS & ALLOWANCES</span><span>AMOUNT (₹)</span></div>
                                        <div className="flex justify-between pl-4 border-l border-slate-700"><span>DEDUCTIONS</span><span>AMOUNT (₹)</span></div>
                                    </div>
                                    <div className="divide-y divide-slate-100 bg-white">
                                        {Array.from({ length: Math.max(viewingHistoricalSlip.earnings?.length || 0, viewingHistoricalSlip.deductions?.length || 0, 4) }).map((_, idx) => {
                                            const e = viewingHistoricalSlip.earnings?.[idx]
                                            const d = viewingHistoricalSlip.deductions?.[idx]
                                            return (
                                                <div key={idx} className="grid grid-cols-2 text-[11px] px-5 py-2.5">
                                                    <div className="flex justify-between pr-4 items-center">
                                                        <span className={e ? "text-slate-700 font-medium" : "text-slate-300"}>{e ? e.name : "–"}</span>
                                                        <span className={e ? "font-bold text-slate-900 font-mono" : "text-slate-300"}>{e ? `₹${Number(e.amount).toLocaleString("en-IN")}` : "–"}</span>
                                                    </div>
                                                    <div className="flex justify-between pl-4 border-l border-slate-200 items-center">
                                                        <span className={d ? "text-slate-700 font-medium" : "text-slate-300"}>{d ? d.name : "–"}</span>
                                                        <span className={d ? (d.amount > 0 ? "font-bold text-rose-600 font-mono" : "font-bold text-slate-900 font-mono") : "text-slate-300"}>
                                                            {d ? `₹${Number(d.amount).toLocaleString("en-IN")}` : "–"}
                                                        </span>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>
                                    <div className="grid grid-cols-2 bg-slate-50 px-5 py-3 font-bold text-xs border-t border-slate-200">
                                        <div className="flex justify-between pr-4"><span>Total Gross Earnings</span><span className="font-extrabold text-slate-900 font-mono">₹{Number(viewingHistoricalSlip.grossEarnings).toLocaleString("en-IN")}</span></div>
                                        <div className="flex justify-between pl-4 border-l border-slate-200"><span>Total Deductions</span><span className="font-extrabold text-rose-600 font-mono">₹{Number(viewingHistoricalSlip.totalDeductions).toLocaleString("en-IN")}</span></div>
                                    </div>
                                </div>

                                <div className="bg-[#059669] rounded-xl p-4 text-white flex items-center justify-between mb-4">
                                    <div>
                                        <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-100">NET TAKE-HOME PAY (IN-HAND)</div>
                                        <div className="text-xs text-emerald-50 mt-1 italic">Amount in words: {viewingHistoricalSlip.netPayInWords} Rupees Only</div>
                                    </div>
                                    <div className="text-2xl font-black text-white font-mono">₹{Number(viewingHistoricalSlip.netPay).toLocaleString("en-IN")}</div>
                                </div>

                                <div className="bg-amber-50/80 border border-amber-200/80 text-amber-900 text-[11px] rounded-xl px-4 py-3 mb-3 flex items-center gap-2.5">
                                    <Info className="h-4 w-4 text-amber-600 shrink-0" />
                                    <span>
                                        <strong>Important Note:</strong> After releasing, it may take up to 72 hours to credit to your source account.
                                    </span>
                                </div>

                                {viewingHistoricalSlip.notes && (
                                    <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 mb-4 text-xs text-slate-700">
                                        <strong>Remarks:</strong> {viewingHistoricalSlip.notes}
                                    </div>
                                )}

                                <div className="flex items-center justify-between pt-4 border-t border-slate-200 text-[10px] text-slate-400">
                                    <div>Note: This is an official computer-generated statement issued by Engineers Parcel.</div>
                                    <div className="text-right">
                                        <div className="font-serif italic font-bold text-slate-900">Engineers Parcel</div>
                                        <div className="text-slate-600 text-[9px]">Authorized Signatory</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick Staff Selection Modal for Salary Release */}
            {isSelectUserModalOpen && (
                <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setIsSelectUserModalOpen(false)} />
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg max-h-[85vh] flex flex-col relative z-10 overflow-hidden">
                        <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-emerald-50/50">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold">
                                    <IndianRupee className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-gray-900">Select Staff to Release Salary</h3>
                                    <p className="text-xs text-gray-500">Pick an employee to prepare their monthly statement</p>
                                </div>
                            </div>
                            <button
                                onClick={() => setIsSelectUserModalOpen(false)}
                                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="p-4 overflow-y-auto space-y-2 flex-1 divide-y divide-gray-50">
                            {users.map(u => (
                                <div
                                    key={u._id}
                                    onClick={() => {
                                        setIsSelectUserModalOpen(false);
                                        handleOpenSalaryModal(u);
                                    }}
                                    className="p-3 rounded-2xl hover:bg-emerald-50/60 cursor-pointer transition-all flex items-center justify-between group"
                                >
                                    <div className="flex items-center gap-3">
                                        <div className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-xs">
                                            {u.name?.charAt(0).toUpperCase()}
                                        </div>
                                        <div>
                                            <div className="text-sm font-bold text-gray-900 group-hover:text-emerald-700">{u.name}</div>
                                            <div className="text-xs text-gray-500">{u.designation || u.role} &bull; {u.email || "No email"}</div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {Number(u.salaryDetails?.basicSalary) > 0 && (
                                            <span className="text-xs font-semibold text-gray-500">₹{Number(u.salaryDetails.basicSalary).toLocaleString("en-IN")}</span>
                                        )}
                                        <span className="text-xs font-bold text-emerald-600 bg-emerald-100/70 px-2.5 py-1 rounded-lg group-hover:bg-emerald-600 group-hover:text-white transition-all">
                                            Select &rarr;
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                ⭐ SALARY RELEASE & STATEMENT MODAL
            ══════════════════════════════════════════════════════════════════════ */}
            {isSalaryModalOpen && selectedSalaryUser && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4">
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsSalaryModalOpen(false)} />
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col relative z-10 overflow-hidden transform transition-all animate-in zoom-in duration-200 border border-gray-100">

                        {/* Top Header */}
                        <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="h-10 w-10 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center font-bold">
                                    <IndianRupee className="h-5 w-5" />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2.5">
                                        <h2 className="text-base font-bold text-gray-900">Salary Release & Statement</h2>
                                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                            {lastReleasedSlip ? "Released" : "Draft / Unreleased"}
                                        </span>
                                    </div>
                                    <p className="text-xs text-gray-500 mt-0.5">
                                        Employee: <strong className="text-gray-800">{selectedSalaryUser.name}</strong> ({selectedSalaryUser.email || "No email"})
                                    </p>
                                </div>
                            </div>

                            {/* Segmented Switcher Controls */}
                            <div className="flex items-center gap-2">
                                <div className="flex items-center bg-gray-100 p-1 rounded-xl border border-gray-200 text-xs font-semibold">
                                    <button
                                        type="button"
                                        onClick={() => setSalaryTab("edit")}
                                        className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${salaryTab === "edit" ? "bg-white text-gray-900 shadow-xs" : "text-gray-500 hover:text-gray-800"}`}
                                    >
                                        <Edit2 className="h-3.5 w-3.5" />
                                        <span>Edit Breakdown</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSalaryTab("preview")}
                                        className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${salaryTab === "preview" ? "bg-emerald-600 text-white shadow-xs" : "text-gray-500 hover:text-gray-800"}`}
                                    >
                                        <Eye className="h-3.5 w-3.5" />
                                        <span>Preview Payslip</span>
                                    </button>
                                </div>
                                <button
                                    onClick={() => setIsSalaryModalOpen(false)}
                                    className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-all"
                                >
                                    <X className="h-5 w-5" />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-white">

                            {/* ─── TAB 1: EDIT BREAKDOWN ─── */}
                            {salaryTab === "edit" ? (
                                <div className="space-y-6">

                                    {/* Top Metadata Fields Card */}
                                    <div className="border border-gray-200 rounded-2xl p-5 bg-white shadow-2xs space-y-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Pay Month</label>
                                                <select
                                                    value={payMonth}
                                                    onChange={(e) => {
                                                        const newM = e.target.value
                                                        setPayMonth(newM)
                                                        setRemarksNote(`Salary released for ${newM} ${payYear}`)
                                                        const pad = (n) => String(n).padStart(2, "0")
                                                        const mIdx = MONTHS_LIST.indexOf(newM)
                                                        const y = Number(payYear)
                                                        const sStr = `${y}-${pad(mIdx + 1)}-01`
                                                        const lD = new Date(y, mIdx + 1, 0).getDate()
                                                        const eStr = `${y}-${pad(mIdx + 1)}-${pad(lD)}`
                                                        setIncentiveStartDate(sStr)
                                                        setIncentiveEndDate(eStr)
                                                        fetchUserIncentive(selectedSalaryUser, sStr, eStr, true, newM, payYear)
                                                    }}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                >
                                                    {MONTHS_LIST.map(m => (
                                                        <option key={m} value={m}>{m}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Pay Year</label>
                                                <select
                                                    value={payYear}
                                                    onChange={(e) => {
                                                        const newY = e.target.value
                                                        setPayYear(newY)
                                                        setRemarksNote(`Salary released for ${payMonth} ${newY}`)
                                                        const pad = (n) => String(n).padStart(2, "0")
                                                        const mIdx = MONTHS_LIST.indexOf(payMonth)
                                                        const y = Number(newY)
                                                        const sStr = `${y}-${pad(mIdx + 1)}-01`
                                                        const lD = new Date(y, mIdx + 1, 0).getDate()
                                                        const eStr = `${y}-${pad(mIdx + 1)}-${pad(lD)}`
                                                        setIncentiveStartDate(sStr)
                                                        setIncentiveEndDate(eStr)
                                                        fetchUserIncentive(selectedSalaryUser, sStr, eStr, true, payMonth, newY)
                                                    }}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                >
                                                    {YEARS_LIST.map(y => (
                                                        <option key={y} value={y}>{y}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Payment Date</label>
                                                <input
                                                    type="date"
                                                    value={paymentDate}
                                                    onChange={(e) => setPaymentDate(e.target.value)}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Employee ID</label>
                                                <input
                                                    type="text"
                                                    value={employeeIdInput}
                                                    onChange={(e) => setEmployeeIdInput(e.target.value)}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-primary-600 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="EMP-001"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 pt-2 border-t border-gray-100">
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Designation</label>
                                                <input
                                                    type="text"
                                                    value={designationInput}
                                                    onChange={(e) => setDesignationInput(e.target.value)}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="Software Development Engineer"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Total Working Days</label>
                                                <input
                                                    type="number"
                                                    min="1"
                                                    max="31"
                                                    value={workingDays}
                                                    onChange={(e) => setWorkingDays(Number(e.target.value) || 30)}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Paid / Present Days</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max="31"
                                                    value={paidDays}
                                                    onChange={(e) => {
                                                        const p = Number(e.target.value) || 0
                                                        setPaidDays(p)
                                                        setLossOfPayDays(Math.max(0, workingDays - p))
                                                    }}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                />
                                            </div>
                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">Loss of Pay (LOP) Days</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max="31"
                                                    value={lossOfPayDays}
                                                    onChange={(e) => setLossOfPayDays(Number(e.target.value) || 0)}
                                                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-rose-600 outline-none focus:ring-2 focus:ring-rose-500"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Two Cards: Earnings vs Deductions */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                                        {/* Card 1: Earnings & Allowances */}
                                        <div className="border border-gray-200 rounded-2xl p-5 bg-white shadow-2xs space-y-4">
                                            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-2.5 w-2.5 rounded-full bg-emerald-500"></div>
                                                    <h3 className="text-sm font-bold text-gray-900">Earnings & Allowances</h3>
                                                </div>
                                                <span className="text-sm font-extrabold text-emerald-600">
                                                    ₹{grossEarnings.toLocaleString("en-IN")}
                                                </span>
                                            </div>

                                            <div>
                                                <label className="text-xs font-semibold text-gray-700 block mb-1">
                                                    Base / Basic Monthly Salary (₹) *
                                                </label>
                                                <input
                                                    type="number"
                                                    value={baseSalary}
                                                    onChange={(e) => setBaseSalary(Number(e.target.value) || 0)}
                                                    className="w-full px-3.5 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="50000"
                                                />
                                            </div>

                                            {/* Incentive Auto-Fetch from Orders Card */}
                                            <div className="bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-200/90 rounded-2xl p-3.5 space-y-2.5 shadow-2xs">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2">
                                                        <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center font-black shadow-xs shrink-0">
                                                            <Sparkles className="w-4 h-4" />
                                                        </div>
                                                        <div>
                                                            <h4 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                                                                <span>Incentive Report Auto-Fetch</span>
                                                                {incentiveInfo && (
                                                                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold border border-emerald-300">
                                                                        ₹{(incentiveInfo.salaryAddonAmount > 0 ? incentiveInfo.salaryAddonAmount : (incentiveInfo.unredeemedPeriodIncentive ?? incentiveInfo.totalIncentive)).toLocaleString("en-IN")}
                                                                    </span>
                                                                )}
                                                            </h4>
                                                            <p className="text-[10px] text-amber-700/90 font-medium">
                                                                Auto-calculates order incentives for {selectedSalaryUser.name}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <button
                                                        type="button"
                                                        onClick={() => fetchUserIncentive(selectedSalaryUser, incentiveStartDate, incentiveEndDate, true, payMonth, payYear)}
                                                        disabled={isFetchingIncentive}
                                                        className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0"
                                                        title="Fetch incentives for the selected date range"
                                                    >
                                                        <RefreshCw className={`w-3.5 h-3.5 ${isFetchingIncentive ? "animate-spin" : ""}`} />
                                                        <span>{isFetchingIncentive ? "Fetching..." : "Fetch"}</span>
                                                    </button>
                                                </div>

                                                {/* Date Range & Presets */}
                                                <div className="space-y-1.5 pt-1.5 border-t border-amber-200/60">
                                                    <div className="flex items-center justify-between text-[10px] font-bold text-amber-900 flex-wrap gap-1">
                                                        <span>Incentive Cycle:</span>
                                                        <div className="flex items-center gap-1 flex-wrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => applyIncentiveCycle('full_month')}
                                                                className="px-2 py-0.5 rounded-md bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 transition-colors text-[10px] font-bold cursor-pointer"
                                                                title="1st of month to end of month (e.g., 01 Nov to 30 Nov)"
                                                            >
                                                                Full Month (1st–End)
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => applyIncentiveCycle('21_to_20')}
                                                                className="px-2 py-0.5 rounded-md bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 transition-colors text-[10px] font-bold cursor-pointer"
                                                                title="21st of previous month to 20th of current month"
                                                            >
                                                                21st–20th Cycle
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => applyIncentiveCycle('26_to_25')}
                                                                className="px-2 py-0.5 rounded-md bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 transition-colors text-[10px] font-bold cursor-pointer"
                                                                title="26th of previous month to 25th of current month"
                                                            >
                                                                26th–25th Cycle
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-2 gap-2">
                                                        <div>
                                                            <label className="block text-[9px] font-bold text-amber-800 uppercase mb-0.5">From Date</label>
                                                            <input
                                                                type="date"
                                                                value={incentiveStartDate}
                                                                onChange={(e) => setIncentiveStartDate(e.target.value)}
                                                                className="w-full bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-gray-800 outline-none focus:ring-1 focus:ring-amber-500"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-[9px] font-bold text-amber-800 uppercase mb-0.5">To Date</label>
                                                            <input
                                                                type="date"
                                                                value={incentiveEndDate}
                                                                onChange={(e) => setIncentiveEndDate(e.target.value)}
                                                                className="w-full bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-gray-800 outline-none focus:ring-1 focus:ring-amber-500"
                                                            />
                                                        </div>
                                                    </div>
                                                </div>

                                                {incentiveInfo && (
                                                    <div className="space-y-1 text-[11px] font-bold text-emerald-800 bg-white/90 border border-emerald-300 rounded-xl px-2.5 py-2 shadow-2xs">
                                                        {incentiveInfo.salaryAddonAmount > 0 && (
                                                            <div className="flex items-center justify-between bg-violet-50 border border-violet-200 rounded-lg px-2 py-1 text-violet-900">
                                                                <span>
                                                                    💎 EP Wallet Salary Add-on ({incentiveInfo.salaryAddonCount} req): <strong>₹{incentiveInfo.salaryAddonAmount.toLocaleString("en-IN")}</strong>
                                                                </span>
                                                                <span className="text-[10px] text-violet-700 font-extrabold uppercase">✓ Auto-Marks Paid on Release</span>
                                                            </div>
                                                        )}
                                                        <div className="flex items-center justify-between">
                                                            <span>
                                                                📦 {incentiveInfo.orderCount} Orders · {incentiveInfo.totalIncentive.toLocaleString("en-IN")} Period Unlocked EP Pts
                                                                {incentiveInfo.salaryAddonAmount > 0
                                                                    ? " (Wallet-settled)"
                                                                    : (incentiveInfo.unredeemedPeriodIncentive < incentiveInfo.totalIncentive
                                                                        ? ` · ₹${incentiveInfo.unredeemedPeriodIncentive.toLocaleString("en-IN")} unredeemed`
                                                                        : "")}
                                                            </span>
                                                            <span className="text-[10px] text-emerald-600 font-extrabold uppercase">
                                                                {incentiveInfo.salaryAddonAmount > 0
                                                                    ? "Via Add-on"
                                                                    : (incentiveInfo.unredeemedPeriodIncentive > 0 ? "✓ Added to Allowances" : "Already Redeemed")}
                                                            </span>
                                                        </div>
                                                        {(incentiveInfo.riderFuelIncentive > 0 || incentiveInfo.riderFuelKm > 0 || incentiveInfo.fuelRatePerKm > 0 || incentiveInfo.riderFuelPendingKm > 0) && (
                                                            <div className="flex items-center justify-between pt-1 border-t border-emerald-100 text-teal-800">
                                                                <span>
                                                                    ⛽ Fuel ({incentiveInfo.vehicleType === "four_wheeler" ? "4W" : incentiveInfo.vehicleType === "two_wheeler" ? "2W" : "Rate"} @ ₹{incentiveInfo.fuelRatePerKm || 0}/km): {incentiveInfo.riderFuelKm || 0} km ({incentiveInfo.riderFuelLogsCount || 0} logs) = <strong>₹{(incentiveInfo.riderFuelIncentive || 0).toLocaleString("en-IN")}</strong>
                                                                </span>
                                                                {incentiveInfo.riderFuelPendingKm > 0 && (
                                                                    <span className="text-[10px] text-amber-700 font-bold">
                                                                        +{incentiveInfo.riderFuelPendingKm} km pending
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                        {incentiveInfo.availableWalletBalance !== undefined && (
                                                            <div className="text-[10px] font-medium text-emerald-700">
                                                                EP Wallet Bal: {incentiveInfo.availableWalletBalance} Pts · Pending Unlock: {incentiveInfo.pendingWalletPoints || 0} Pts · Requested Payout: {incentiveInfo.requestedRedemptionPoints || 0} Pts
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="space-y-2.5">
                                                {allowancesList.map((item) => (
                                                    <div key={item.id} className="flex items-center gap-2 bg-gray-50 p-2 rounded-xl border border-gray-200">
                                                        <input
                                                            type="text"
                                                            value={item.name}
                                                            onChange={(e) => setAllowancesList(allowancesList.map(a => a.id === item.id ? { ...a, name: e.target.value } : a))}
                                                            className="flex-1 text-xs font-medium text-gray-800 bg-transparent border-none outline-none px-1"
                                                            placeholder="Allowance Name"
                                                        />
                                                        <div className="w-24 flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-gray-200">
                                                            <span className="text-xs text-gray-500">₹</span>
                                                            <input
                                                                type="number"
                                                                value={item.amount}
                                                                onChange={(e) => setAllowancesList(allowancesList.map(a => a.id === item.id ? { ...a, amount: Number(e.target.value) || 0 } : a))}
                                                                className="w-full text-right text-xs font-bold text-gray-900 bg-transparent border-none outline-none"
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setAllowancesList(allowancesList.filter(a => a.id !== item.id))}
                                                            className="text-gray-300 hover:text-red-500 p-1 transition-colors"
                                                        >
                                                            <Trash className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => handleQuickAddAllowance("Special Allowance")}
                                                className="w-full py-2 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-bold rounded-xl border border-dashed border-gray-300 flex items-center justify-center gap-1.5 transition-all"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                <span>+ Add Allowance / Incentive</span>
                                            </button>

                                            <div className="pt-2">
                                                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">Quick add:</div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {["+Incentive", "+Fuel Incentive", "+Performance Bonus", "+HRA", "+Travel Allowance"].map((chip) => (
                                                        <button
                                                            key={chip}
                                                            type="button"
                                                            onClick={() => handleQuickAddAllowance(chip.replace("+", ""))}
                                                            className="px-2.5 py-1 bg-gray-100 hover:bg-emerald-50 hover:text-emerald-700 text-gray-600 rounded-lg text-[11px] font-medium transition-colors border border-gray-200"
                                                        >
                                                            {chip}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 2: Deductions */}
                                        <div className="border border-gray-200 rounded-2xl p-5 bg-white shadow-2xs space-y-4">
                                            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                                                <div className="flex items-center gap-2">
                                                    <div className="h-2.5 w-2.5 rounded-full bg-rose-500"></div>
                                                    <h3 className="text-sm font-bold text-gray-900">Deductions</h3>
                                                </div>
                                                <span className="text-sm font-extrabold text-rose-600">
                                                    -₹{totalDeductions.toLocaleString("en-IN")}
                                                </span>
                                            </div>

                                            <div className="space-y-2.5">
                                                {deductionsList.map((item) => (
                                                    <div key={item.id} className="flex items-center gap-2 bg-gray-50 p-2 rounded-xl border border-gray-200">
                                                        <input
                                                            type="text"
                                                            value={item.name}
                                                            onChange={(e) => setDeductionsList(deductionsList.map(d => d.id === item.id ? { ...d, name: e.target.value } : d))}
                                                            className="flex-1 text-xs font-medium text-gray-800 bg-transparent border-none outline-none px-1"
                                                            placeholder="Deduction Name"
                                                        />
                                                        <div className="w-24 flex items-center gap-1 bg-white px-2 py-1 rounded-lg border border-gray-200">
                                                            <span className="text-xs text-rose-500">₹</span>
                                                            <input
                                                                type="number"
                                                                value={item.amount}
                                                                onChange={(e) => setDeductionsList(deductionsList.map(d => d.id === item.id ? { ...d, amount: Number(e.target.value) || 0 } : d))}
                                                                className="w-full text-right text-xs font-bold text-rose-600 bg-transparent border-none outline-none"
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => setDeductionsList(deductionsList.filter(d => d.id !== item.id))}
                                                            className="text-gray-300 hover:text-red-500 p-1 transition-colors"
                                                        >
                                                            <Trash className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => handleQuickAddDeduction("Advance Salary Recovery")}
                                                className="w-full py-2 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-bold rounded-xl border border-dashed border-gray-300 flex items-center justify-center gap-1.5 transition-all"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                <span>+ Add Deduction</span>
                                            </button>

                                            <div className="pt-2">
                                                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">Quick add:</div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {["+Provident Fund (PF)", "+Professional Tax", "+TDS / Tax", "+Unpaid Leave (LOP)"].map((chip) => (
                                                        <button
                                                            key={chip}
                                                            type="button"
                                                            onClick={() => handleQuickAddDeduction(chip.replace("+", ""))}
                                                            className="px-2.5 py-1 bg-gray-100 hover:bg-rose-50 hover:text-rose-700 text-gray-600 rounded-lg text-[11px] font-medium transition-colors border border-gray-200"
                                                        >
                                                            {chip}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Sleek Dark Summary Bar */}
                                    <div className="bg-slate-900 text-white rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md">
                                        <div className="flex items-center gap-8">
                                            <div>
                                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">GROSS EARNINGS</div>
                                                <div className="text-xl font-extrabold text-white mt-0.5">₹{grossEarnings.toLocaleString("en-IN")}</div>
                                            </div>
                                            <div>
                                                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">TOTAL DEDUCTIONS</div>
                                                <div className="text-xl font-extrabold text-rose-400 mt-0.5">-₹{totalDeductions.toLocaleString("en-IN")}</div>
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest">NET TAKE-HOME PAY</div>
                                            <div className="text-3xl font-black text-emerald-400 mt-0.5">₹{netPay.toLocaleString("en-IN")}</div>
                                        </div>
                                    </div>

                                    {/* Remarks / Payment Note */}
                                    <div>
                                        <label className="text-xs font-semibold text-gray-700 block mb-1">
                                            Remarks / Payment Note
                                        </label>
                                        <input
                                            type="text"
                                            value={remarksNote}
                                            onChange={(e) => setRemarksNote(e.target.value)}
                                            className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                            placeholder="Salary released for November 2026"
                                        />
                                    </div>

                                    {/* Checkboxes */}
                                    <div className="space-y-2 pt-1">
                                        <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-gray-700">
                                            <input
                                                type="checkbox"
                                                checked={sendEmailChecked}
                                                onChange={(e) => setSendEmailChecked(e.target.checked)}
                                                className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4"
                                            />
                                            <span>
                                                Send official Salary Statement email to <strong>{selectedSalaryUser.email || "registered email"}</strong>
                                            </span>
                                        </label>
                                        <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-gray-700">
                                            <input
                                                type="checkbox"
                                                checked={updateDefaultChecked}
                                                onChange={(e) => setUpdateDefaultChecked(e.target.checked)}
                                                className="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4"
                                            />
                                            <span>
                                                Update base salary (₹{baseSalary.toLocaleString("en-IN")}) and designation as default for this employee profile
                                            </span>
                                        </label>
                                    </div>

                                    {/* Previous Slips History for this user */}
                                    {salaryHistory.length > 0 && (
                                        <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50">
                                            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                                <Clock className="h-4 w-4 text-emerald-600" />
                                                Past Slips for {selectedSalaryUser.name}
                                            </h4>
                                            <div className="flex flex-wrap gap-2">
                                                {salaryHistory.map((slip) => (
                                                    <div key={slip._id} className="flex items-center gap-2 px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs shadow-2xs">
                                                        <span className="font-semibold text-slate-800">{slip.payPeriod}</span>
                                                        <span className="font-bold text-emerald-700">₹{Number(slip.netPay).toLocaleString("en-IN")}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewingHistoricalSlip(slip)}
                                                            className="text-primary-600 hover:text-primary-800 p-0.5"
                                                            title="View Slip"
                                                        >
                                                            <Eye className="h-3.5 w-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDownloadPdf(slip._id)}
                                                            className="text-gray-400 hover:text-emerald-700 p-0.5"
                                                            title="Download Slip PDF"
                                                        >
                                                            <Download className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                </div>
                            ) : (
                                /* ─── TAB 2: INTERACTIVE PREVIEW (Ultra-Clean Executive Corporate Design) ─── */
                                <div className="py-2">
                                    <div className="bg-white border border-slate-200 rounded-2xl shadow-xl p-8 max-w-2xl mx-auto text-slate-800 font-sans text-xs">

                                        {/* 1. Company Letterhead Header */}
                                        <div className="flex items-start justify-between border-b border-slate-200 pb-5 mb-5">
                                            <div>
                                                <div className="h-11 mb-2.5 flex items-center">
                                                    <img
                                                        src="/company-logo.jpg"
                                                        alt="Engineers Parcel"
                                                        className="h-11 w-auto object-contain"
                                                        onError={(e) => { e.target.src = "/logo.png" }}
                                                    />
                                                </div>
                                                <h2 className="text-xs font-bold text-slate-900 tracking-tight">
                                                    SRQ Engineers Parcel and Haul Private Limited
                                                </h2>
                                                <p className="text-[10px] text-slate-500 mt-0.5">
                                                    IIT (ISM) Dhanbad - 826004, Jharkhand, India &bull; CIN: U63090JH2023PTC021234
                                                </p>
                                                <p className="text-[10px] text-slate-400">
                                                    Contact: 9708815717 / 9525801506 &bull; info@engineersparcel.in
                                                </p>
                                            </div>
                                            <div className="text-right">
                                                <span className="inline-block text-[10px] font-bold uppercase tracking-widest bg-cyan-50 text-cyan-700 px-3 py-1 rounded-full border border-cyan-200/80 mb-2 shadow-2xs">
                                                    CONFIDENTIAL PAYSLIP
                                                </span>
                                                <div className="text-lg font-black text-slate-900 uppercase tracking-tight">
                                                    {payPeriodText}
                                                </div>
                                                <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                                                    Pay Date: {new Date(paymentDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                                                </div>
                                            </div>
                                        </div>

                                        {/* 2. Employee Details Card (Clean 4 Columns x 2 Rows) */}
                                        <div className="border border-slate-200/90 rounded-xl bg-slate-50/50 p-4 mb-3 text-[11px] grid grid-cols-2 sm:grid-cols-4 gap-y-3.5 gap-x-4">
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">EMPLOYEE NAME</div>
                                                <div className="font-bold text-slate-900 mt-0.5 text-xs">{selectedSalaryUser.name}</div>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">EMPLOYEE ID</div>
                                                <div className="font-bold text-primary-600 mt-0.5">{employeeIdInput || selectedSalaryUser.username || "EMP-001"}</div>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">DESIGNATION</div>
                                                <div className="font-bold text-slate-900 mt-0.5">{designationInput || "Operations Executive"}</div>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">PAYMENT METHOD</div>
                                                <div className="font-semibold text-slate-800 mt-0.5">Direct Bank Transfer / NEFT</div>
                                            </div>

                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">EMAIL ADDRESS</div>
                                                <div className="text-slate-600 mt-0.5 truncate">{selectedSalaryUser.email || "N/A"}</div>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">MOBILE CONTACT</div>
                                                <div className="text-slate-800 mt-0.5">{selectedSalaryUser.phone || "N/A"}</div>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">PAY PERIOD</div>
                                                <div className="font-medium text-slate-800 mt-0.5">{payPeriodText}</div>
                                            </div>
                                            <div>
                                                <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">RELEASE STATUS</div>
                                                <div className="font-bold text-emerald-600 mt-0.5 flex items-center gap-1.5">
                                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                                    Verified Ready
                                                </div>
                                            </div>
                                        </div>

                                        {/* 3. Dedicated Attendance & Bank Strip (Breathing Room) */}
                                        <div className="bg-slate-100/70 border border-slate-200/80 rounded-xl px-4 py-2.5 mb-5 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-slate-400 text-[10px] uppercase font-bold">Total Days:</span>
                                                <strong className="text-slate-900">{workingDays}</strong>
                                            </div>
                                            <div className="h-3 w-px bg-slate-300 hidden sm:block"></div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-slate-400 text-[10px] uppercase font-bold">Paid Days:</span>
                                                <strong className="text-slate-900">{paidDays}</strong>
                                            </div>
                                            <div className="h-3 w-px bg-slate-300 hidden sm:block"></div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-slate-400 text-[10px] uppercase font-bold">Loss of Pay (LOP):</span>
                                                <strong className={lossOfPayDays > 0 ? "text-rose-600" : "text-slate-900"}>{lossOfPayDays}</strong>
                                            </div>
                                            <div className="h-3 w-px bg-slate-300 hidden sm:block"></div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-slate-400 text-[10px] uppercase font-bold">Bank & A/C:</span>
                                                <strong className="text-slate-900 truncate">
                                                    {selectedSalaryUser.bankDetails?.bankName || "SBI"} ({selectedSalaryUser.bankDetails?.accountNumber?.slice(-4) ? '••••' + selectedSalaryUser.bankDetails.accountNumber.slice(-4) : 'NEFT'})
                                                </strong>
                                            </div>
                                        </div>

                                        {/* 4. Two-Column Table with Solid Dark Headers matching reference */}
                                        <div className="border border-slate-200 rounded-xl overflow-hidden mb-5">
                                            <div className="grid grid-cols-2 bg-slate-900 text-white font-bold text-[11px] uppercase tracking-wider px-5 py-3">
                                                <div className="flex justify-between pr-4">
                                                    <span>EARNINGS & ALLOWANCES</span>
                                                    <span>AMOUNT (₹)</span>
                                                </div>
                                                <div className="flex justify-between pl-4 border-l border-slate-700">
                                                    <span>DEDUCTIONS</span>
                                                    <span>AMOUNT (₹)</span>
                                                </div>
                                            </div>

                                            <div className="divide-y divide-slate-100 bg-white">
                                                {Array.from({ length: Math.max(fullEarningsArray.length, deductionsList.length, 4) }).map((_, idx) => {
                                                    const e = fullEarningsArray[idx]
                                                    const d = deductionsList[idx]
                                                    return (
                                                        <div key={idx} className="grid grid-cols-2 text-[11px] px-5 py-2.5 hover:bg-slate-50/60 transition-colors">
                                                            <div className="flex justify-between pr-4 items-center">
                                                                <span className={e ? "text-slate-700 font-medium" : "text-slate-300"}>
                                                                    {e ? e.name : "–"}
                                                                </span>
                                                                <span className={e ? "font-bold text-slate-900 font-mono tabular-nums" : "text-slate-300"}>
                                                                    {e ? `₹${Number(e.amount).toLocaleString("en-IN")}` : "–"}
                                                                </span>
                                                            </div>
                                                            <div className="flex justify-between pl-4 border-l border-slate-200 items-center">
                                                                <span className={d ? "text-slate-700 font-medium" : "text-slate-300"}>
                                                                    {d ? d.name : "–"}
                                                                </span>
                                                                <span className={d ? (d.amount > 0 ? "font-bold text-rose-600 font-mono tabular-nums" : "font-bold text-slate-900 font-mono tabular-nums") : "text-slate-300"}>
                                                                    {d ? `₹${Number(d.amount).toLocaleString("en-IN")}` : "–"}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>

                                            {/* Subtotals Row */}
                                            <div className="grid grid-cols-2 bg-slate-50/90 px-5 py-3 font-bold text-xs border-t border-slate-200">
                                                <div className="flex justify-between pr-4 text-slate-900 items-center">
                                                    <span>Total Gross Earnings</span>
                                                    <span className="font-extrabold text-slate-900 font-mono tabular-nums">
                                                        ₹{grossEarnings.toLocaleString("en-IN")}
                                                    </span>
                                                </div>
                                                <div className="flex justify-between pl-4 border-l border-slate-200 text-slate-900 items-center">
                                                    <span>Total Deductions</span>
                                                    <span className="font-extrabold text-rose-600 font-mono tabular-nums">
                                                        ₹{totalDeductions.toLocaleString("en-IN")}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* 5. Net Take-Home Pay Banner */}
                                        <div className="bg-[#059669] rounded-xl p-4 sm:p-5 text-white flex items-center justify-between mb-4 shadow-sm">
                                            <div>
                                                <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-100">
                                                    NET TAKE-HOME PAY (IN-HAND)
                                                </div>
                                                <div className="text-xs text-emerald-50 mt-1 font-medium italic">
                                                    Amount in words: {netPayInWords} Rupees Only
                                                </div>
                                            </div>
                                            <div className="text-2xl sm:text-3xl font-black text-white font-mono tabular-nums tracking-tight">
                                                ₹{netPay.toLocaleString("en-IN")}
                                            </div>
                                        </div>

                                        {/* 6. Important Note Alert Box */}
                                        <div className="bg-amber-50/80 border border-amber-200/80 text-amber-900 text-[11px] rounded-xl px-4 py-3 mb-3 flex items-center gap-2.5">
                                            <Info className="h-4 w-4 text-amber-600 shrink-0" />
                                            <span>
                                                <strong>Important Note:</strong> After releasing, it may take up to 72 hours to credit to your source account.
                                            </span>
                                        </div>

                                        {/* 7. Remarks Box */}
                                        <div className="bg-slate-50 border border-slate-200/80 text-slate-700 text-[11px] rounded-xl px-4 py-3 mb-5 font-medium flex items-center justify-between">
                                            <div>
                                                <strong className="text-slate-900">Remarks:</strong> {remarksNote || `Salary released for ${payPeriodText}`}
                                            </div>
                                            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Payroll Verified</span>
                                        </div>

                                        {/* 8. Signatory & Legal Disclaimer Footer */}
                                        <div className="flex items-center justify-between pt-5 border-t border-slate-200 text-[10px] text-slate-400">
                                            <div className="max-w-xs leading-relaxed">
                                                Note: This is a computer-generated salary statement issued by Engineers Parcel. It does not require a physical signature. For discrepancies, please notify the Accounts/HR Department within 5 working days.
                                            </div>
                                            <div className="text-right">
                                                <div className="font-serif italic font-bold text-slate-900 text-sm">Engineers Parcel</div>
                                                <div className="text-slate-600 font-semibold mt-0.5">Authorized Signatory</div>
                                                <div className="text-[9px] text-slate-400">Management</div>
                                            </div>
                                        </div>

                                    </div>
                                </div>
                            )}

                        </div>

                        {/* Modal Footer Actions */}
                        <div className="bg-gray-50 border-t border-gray-200 px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                                {salaryTab === "preview" ? (
                                    <button
                                        type="button"
                                        onClick={() => setSalaryTab("edit")}
                                        className="text-primary-600 hover:text-primary-800 font-bold flex items-center gap-1"
                                    >
                                        &larr; Back to Edit Breakdown
                                    </button>
                                ) : (
                                    <span className="flex items-center gap-1 text-gray-500">
                                        <Info className="h-3.5 w-3.5 text-gray-400" />
                                        Switch to <strong>Preview Payslip</strong> to review before releasing.
                                    </span>
                                )}
                            </div>

                            <div className="flex items-center gap-2.5 w-full sm:w-auto">
                                <button
                                    type="button"
                                    onClick={() => handleDownloadPdf()}
                                    className="px-4 py-2.5 bg-white hover:bg-gray-100 text-gray-700 font-bold text-xs rounded-xl border border-gray-300 flex items-center gap-1.5 transition-all shadow-2xs"
                                >
                                    <Download className="h-4 w-4" />
                                    Download Statement (PDF)
                                </button>

                                <button
                                    type="button"
                                    disabled={releasingSalary}
                                    onClick={() => handleReleaseSalary(true)}
                                    className="flex-1 sm:flex-initial px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-200 flex items-center justify-center gap-2 transition-all hover:scale-[1.02]"
                                >
                                    {releasingSalary ? (
                                        <>
                                            <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                            <span>Releasing & Sending Mail...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Send className="h-4 w-4" />
                                            <span>Release Salary & Send Email</span>
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>

                    </div>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════════════
                ⭐ ADD / EDIT USER & SALARY STRUCTURE MODAL
            ══════════════════════════════════════════════════════════════════════ */}
            {isModalOpen && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setIsModalOpen(false)} />
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col relative z-10 overflow-hidden transform transition-all animate-in zoom-in duration-200">
                        <div className="bg-primary-600 p-5 text-white flex justify-between items-center">
                            <div>
                                <h2 className="text-xl font-bold flex items-center gap-2">
                                    {editingUser ? <Edit2 className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
                                    {editingUser ? "Edit User Profile & Salary Structure" : "Add New User / Staff"}
                                </h2>
                                <p className="text-xs text-primary-100 mt-0.5">
                                    Configure credentials, role, default basic salary, PF, TDS, and bank account
                                </p>
                            </div>
                            <button
                                onClick={() => setIsModalOpen(false)}
                                className="p-2 hover:bg-white/10 rounded-full transition-colors"
                            >
                                <X className="h-6 w-6" />
                            </button>
                        </div>

                        {/* Modal Tab Switcher */}
                        <div className="flex border-b border-gray-100 bg-gray-50/80 px-6 pt-3">
                            <button
                                type="button"
                                onClick={() => setModalTab("general")}
                                className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${modalTab === "general" ? "border-primary-600 text-primary-600" : "border-transparent text-gray-400 hover:text-gray-600"}`}
                            >
                                <Users className="h-4 w-4" />
                                1. Account & Designation
                            </button>
                            <button
                                type="button"
                                onClick={() => setModalTab("salary")}
                                className={`pb-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 ${modalTab === "salary" ? "border-primary-600 text-primary-600" : "border-transparent text-gray-400 hover:text-gray-600"}`}
                            >
                                <IndianRupee className="h-4 w-4" />
                                2. Salary Structure & Bank/Tax Details
                            </button>
                        </div>

                        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
                            {modalTab === "general" ? (
                                <div className="space-y-4">
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="col-span-2">
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Full Name *</label>
                                            <input
                                                type="text"
                                                required
                                                value={formData.name}
                                                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="e.g. Rahul Sharma"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Username *</label>
                                            <input
                                                type="text"
                                                required
                                                value={formData.username}
                                                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="rahul.sharma"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Role *</label>
                                            <select
                                                value={formData.role}
                                                onChange={(e) => {
                                                    const newRole = e.target.value;
                                                    if (newRole === "rider" && !formData.vehicleType) {
                                                        setFormData({
                                                            ...formData,
                                                            role: newRole,
                                                            vehicleType: "two_wheeler",
                                                            fuelRatePerKm: Number(formData.fuelRatePerKm) > 0 ? formData.fuelRatePerKm : 3,
                                                        });
                                                    } else {
                                                        setFormData({ ...formData, role: newRole });
                                                    }
                                                }}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                            >
                                                <option value="staff">Staff (Office / Operations)</option>
                                                <option value="agent">Agent (Booking Counter)</option>
                                                <option value="rider">Rider (Pickup / Delivery)</option>
                                                <option value="admin">Administrator</option>
                                            </select>
                                            {formData.role !== "rider" && !formData.vehicleType && Number(formData.fuelRatePerKm || 0) === 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData({ ...formData, vehicleType: "two_wheeler", fuelRatePerKm: 3 })}
                                                    className="mt-1.5 text-[11px] font-semibold text-teal-600 hover:underline flex items-center gap-1"
                                                >
                                                    <Fuel className="h-3 w-3" /> + Set vehicle &amp; ₹/km fuel rate
                                                </button>
                                            )}
                                        </div>

                                        {(formData.role === "rider" || formData.vehicleType || Number(formData.fuelRatePerKm) > 0) && (
                                            <div className="col-span-2 p-4 rounded-2xl border border-teal-200 bg-teal-50/50 space-y-3">
                                                <div className="flex items-center justify-between">
                                                    <label className="text-xs font-bold text-teal-900 uppercase tracking-wider flex items-center gap-1.5">
                                                        <Fuel className="h-4 w-4 text-teal-600" />
                                                        Rider Vehicle &amp; Fuel Allowance (Per KM)
                                                    </label>
                                                    {formData.role !== "rider" && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setFormData({ ...formData, vehicleType: "", fuelRatePerKm: 0 })}
                                                            className="text-[11px] font-semibold text-gray-500 hover:text-rose-600"
                                                        >
                                                            Clear Vehicle
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const currRate = Number(formData.fuelRatePerKm) || 0;
                                                            setFormData({
                                                                ...formData,
                                                                vehicleType: "two_wheeler",
                                                                fuelRatePerKm: currRate === 0 || currRate === 10 ? 3 : currRate,
                                                            });
                                                        }}
                                                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                                                            formData.vehicleType === "two_wheeler"
                                                                ? "bg-white border-teal-500 ring-2 ring-teal-500/20 text-teal-950 shadow-xs"
                                                                : "bg-white/70 border-gray-200 text-gray-700 hover:bg-white"
                                                        }`}
                                                    >
                                                        <div className={`p-2 rounded-lg ${formData.vehicleType === "two_wheeler" ? "bg-teal-100 text-teal-700" : "bg-gray-100 text-gray-500"}`}>
                                                            <Bike className="h-5 w-5" />
                                                        </div>
                                                        <div>
                                                            <div className="text-xs font-bold">Two-Wheeler (2W)</div>
                                                            <div className="text-[10px] text-gray-500">Bike / Scooter (e.g. ₹3/km)</div>
                                                        </div>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const currRate = Number(formData.fuelRatePerKm) || 0;
                                                            setFormData({
                                                                ...formData,
                                                                vehicleType: "four_wheeler",
                                                                fuelRatePerKm: currRate === 0 || currRate === 3 ? 10 : currRate,
                                                            });
                                                        }}
                                                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                                                            formData.vehicleType === "four_wheeler"
                                                                ? "bg-white border-indigo-500 ring-2 ring-indigo-500/20 text-indigo-950 shadow-xs"
                                                                : "bg-white/70 border-gray-200 text-gray-700 hover:bg-white"
                                                        }`}
                                                    >
                                                        <div className={`p-2 rounded-lg ${formData.vehicleType === "four_wheeler" ? "bg-indigo-100 text-indigo-700" : "bg-gray-100 text-gray-500"}`}>
                                                            <Car className="h-5 w-5" />
                                                        </div>
                                                        <div>
                                                            <div className="text-xs font-bold">Four-Wheeler (4W)</div>
                                                            <div className="text-[10px] text-gray-500">Car / Van / Tempo (e.g. ₹10/km)</div>
                                                        </div>
                                                    </button>
                                                </div>

                                                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                                                    <div className="flex-1">
                                                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                                                            Fuel Rate Paid Per KM (₹ / km) *
                                                        </label>
                                                        <div className="relative flex items-center">
                                                            <span className="absolute left-3 text-xs font-bold text-gray-500">₹</span>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                step="0.5"
                                                                value={formData.fuelRatePerKm}
                                                                onChange={(e) => {
                                                                    const val = e.target.value;
                                                                    setFormData({ ...formData, fuelRatePerKm: val === "" ? "" : Math.max(0, Number(val) || 0) });
                                                                }}
                                                                className="w-full pl-7 pr-14 py-2 bg-white border border-gray-200 rounded-xl text-sm font-extrabold text-gray-900 outline-none focus:ring-2 focus:ring-teal-500"
                                                                placeholder="e.g. 3 or 10"
                                                            />
                                                            <span className="absolute right-3 text-xs font-semibold text-gray-400">/ km</span>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5 sm:pt-5">
                                                        {[3, 4, 5, 10, 12].map((preset) => (
                                                            <button
                                                                key={preset}
                                                                type="button"
                                                                onClick={() => setFormData({ ...formData, fuelRatePerKm: preset })}
                                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                                                    Number(formData.fuelRatePerKm) === preset
                                                                        ? "bg-teal-600 text-white border-teal-600"
                                                                        : "bg-white text-gray-600 border-gray-200 hover:bg-teal-50"
                                                                }`}
                                                            >
                                                                ₹{preset}/km
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="text-[11px] text-teal-800 bg-white/80 px-3 py-1.5 rounded-lg border border-teal-100">
                                                    Preview: For <strong>20 km</strong> ride at <strong>₹{Number(formData.fuelRatePerKm) || 0}/km</strong> → Rider Fuel Incentive = <strong>₹{Math.round((Number(formData.fuelRatePerKm) || 0) * 20)}</strong>
                                                </div>
                                            </div>
                                        )}

                                        <div>
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Designation</label>
                                            <input
                                                type="text"
                                                value={formData.designation}
                                                onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="e.g. Operations Executive"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Department</label>
                                            <input
                                                type="text"
                                                value={formData.department}
                                                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="e.g. Operations & Logistics"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Date of Joining</label>
                                            <input
                                                type="date"
                                                value={formData.joiningDate}
                                                onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">Phone Number</label>
                                            <input
                                                type="tel"
                                                value={formData.phone}
                                                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="10-digit mobile number"
                                            />
                                        </div>

                                        <div className="col-span-2">
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                                                Email Address (Used for sending salary slips) *
                                            </label>
                                            <input
                                                type="email"
                                                value={formData.email}
                                                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="staff@engineersparcel.in"
                                            />
                                        </div>

                                        <div className="col-span-2">
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                                                Password {editingUser && "(Leave blank to keep existing password)"} *
                                            </label>
                                            <input
                                                type="password"
                                                required={!editingUser}
                                                value={formData.password}
                                                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-primary-500 text-sm outline-none"
                                                placeholder="••••••••"
                                            />
                                        </div>
                                        <div className="col-span-2 pt-2 border-t border-gray-100">
                                            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                                                <MapPin className="h-3.5 w-3.5 text-primary-600" />
                                                Workplace Location Policy & Geofencing *
                                            </label>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                                <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                                                    formData.locationAccessMode === "offices_only" ? "bg-emerald-50/70 border-emerald-500 text-emerald-950 shadow-xs" : "bg-white border-gray-200 hover:bg-gray-50 text-gray-700"
                                                }`}>
                                                    <input
                                                        type="radio"
                                                        name="locationAccessMode"
                                                        value="offices_only"
                                                        checked={formData.locationAccessMode === "offices_only"}
                                                        onChange={(e) => setFormData({ ...formData, locationAccessMode: e.target.value })}
                                                        className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                                                    />
                                                    <div>
                                                        <div className="text-xs font-bold flex items-center gap-1">
                                                            🏢 Offices Only
                                                        </div>
                                                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                                                            Work strictly at registered office premises (IIT ISM & branch).
                                                        </p>
                                                    </div>
                                                </label>

                                                <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                                                    formData.locationAccessMode === "pan_india" ? "bg-amber-50/70 border-amber-500 text-amber-950 shadow-xs" : "bg-white border-gray-200 hover:bg-gray-50 text-gray-700"
                                                }`}>
                                                    <input
                                                        type="radio"
                                                        name="locationAccessMode"
                                                        value="pan_india"
                                                        checked={formData.locationAccessMode === "pan_india"}
                                                        onChange={(e) => setFormData({ ...formData, locationAccessMode: e.target.value })}
                                                        className="mt-0.5 text-amber-600 focus:ring-amber-500"
                                                    />
                                                    <div>
                                                        <div className="text-xs font-bold flex items-center gap-1">
                                                            🇮🇳 Pan-India
                                                        </div>
                                                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                                                            Authorized to work from anywhere across India.
                                                        </p>
                                                    </div>
                                                </label>

                                                <label className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-all ${
                                                    formData.locationAccessMode === "global" ? "bg-purple-50/70 border-purple-500 text-purple-950 shadow-xs" : "bg-white border-gray-200 hover:bg-gray-50 text-gray-700"
                                                }`}>
                                                    <input
                                                        type="radio"
                                                        name="locationAccessMode"
                                                        value="global"
                                                        checked={formData.locationAccessMode === "global"}
                                                        onChange={(e) => setFormData({ ...formData, locationAccessMode: e.target.value })}
                                                        className="mt-0.5 text-purple-600 focus:ring-purple-500"
                                                    />
                                                    <div>
                                                        <div className="text-xs font-bold flex items-center gap-1">
                                                            🌍 Global Remote
                                                        </div>
                                                        <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                                                            Unrestricted global remote work access worldwide.
                                                        </p>
                                                    </div>
                                                </label>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 mt-4 p-3 bg-gray-50 rounded-xl">
                                        <input
                                            type="checkbox"
                                            id="isActive"
                                            checked={formData.isActive}
                                            onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                                            className="rounded text-primary-600 focus:ring-primary-500 h-4 w-4"
                                        />
                                        <label htmlFor="isActive" className="text-sm font-medium text-gray-700">Account is active and can login</label>
                                    </div>
                                </div>
                            ) : (
                                /* Tab 2: Salary Structure & Bank/Tax Details */
                                <div className="space-y-6">
                                    {/* Default Monthly Salary & Allowances */}
                                    <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-4 space-y-3">
                                        <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                                            <IndianRupee className="h-4 w-4 text-emerald-600" />
                                            Default Monthly Salary & Allowances
                                        </h4>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Basic Salary (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.basicSalary}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, basicSalary: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="20000"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">House Rent Allowance (HRA) (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.hra}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, hra: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="8000"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Conveyance Allowance (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.conveyanceAllowance}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, conveyanceAllowance: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="1600"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Special Allowance (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.specialAllowance}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, specialAllowance: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-800 outline-none focus:ring-2 focus:ring-emerald-500"
                                                    placeholder="2000"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Default Deductions */}
                                    <div className="bg-rose-50/40 border border-rose-200 rounded-2xl p-4 space-y-3">
                                        <h4 className="text-xs font-bold text-rose-900 uppercase tracking-wider flex items-center gap-1.5">
                                            <Receipt className="h-4 w-4 text-rose-600" />
                                            Statutory Deductions (PF & TDS)
                                        </h4>
                                        <div className="grid grid-cols-3 gap-3">
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">PF Deduction (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.pfDeduction}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, pfDeduction: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-rose-700 outline-none focus:ring-2 focus:ring-rose-500"
                                                    placeholder="1800"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">TDS / Income Tax (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.tdsDeduction}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, tdsDeduction: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-rose-700 outline-none focus:ring-2 focus:ring-rose-500"
                                                    placeholder="500"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Professional Tax (PT) (₹)</label>
                                                <input
                                                    type="number"
                                                    value={formData.salaryDetails.professionalTax}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        salaryDetails: { ...formData.salaryDetails, professionalTax: Number(e.target.value) || 0 }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-rose-700 outline-none focus:ring-2 focus:ring-rose-500"
                                                    placeholder="200"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Bank Account & Tax Identifiers */}
                                    <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-3">
                                        <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                                            <Building className="h-4 w-4 text-primary-600" />
                                            Bank Account & Statutory Identifiers
                                        </h4>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Bank Name</label>
                                                <input
                                                    type="text"
                                                    value={formData.bankDetails.bankName}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        bankDetails: { ...formData.bankDetails, bankName: e.target.value }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-800 outline-none focus:ring-2 focus:ring-primary-500"
                                                    placeholder="e.g. State Bank of India"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">Account Number</label>
                                                <input
                                                    type="text"
                                                    value={formData.bankDetails.accountNumber}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        bankDetails: { ...formData.bankDetails, accountNumber: e.target.value }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-800 outline-none focus:ring-2 focus:ring-primary-500"
                                                    placeholder="Account number"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">IFSC Code</label>
                                                <input
                                                    type="text"
                                                    value={formData.bankDetails.ifscCode}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        bankDetails: { ...formData.bankDetails, ifscCode: e.target.value.toUpperCase() }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-800 outline-none focus:ring-2 focus:ring-primary-500"
                                                    placeholder="SBIN0001234"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">PAN Card Number</label>
                                                <input
                                                    type="text"
                                                    value={formData.bankDetails.panNumber}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        bankDetails: { ...formData.bankDetails, panNumber: e.target.value.toUpperCase() }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono font-bold text-gray-800 outline-none focus:ring-2 focus:ring-primary-500"
                                                    placeholder="ABCDE1234F"
                                                />
                                            </div>
                                            <div className="col-span-2">
                                                <label className="block text-[11px] font-semibold text-gray-600 mb-1">PF / UAN Number</label>
                                                <input
                                                    type="text"
                                                    value={formData.bankDetails.uanNumber}
                                                    onChange={(e) => setFormData({
                                                        ...formData,
                                                        bankDetails: { ...formData.bankDetails, uanNumber: e.target.value }
                                                    })}
                                                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-mono text-gray-800 outline-none focus:ring-2 focus:ring-primary-500"
                                                    placeholder="12-digit UAN"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-3 pt-4 border-t border-gray-100">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="flex-1 px-4 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition-all"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-1 px-4 py-3 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl shadow-lg shadow-primary-100 transition-all"
                                >
                                    {editingUser ? "Save User & Salary Structure" : "Create User"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* View Credentials Modal */}
            {viewingCredentials && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setViewingCredentials(null)} />
                    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm relative z-10 overflow-hidden p-6 text-center">
                        {!isPasswordVerified ? (
                            <div className="space-y-4">
                                <div className="h-16 w-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <Shield className="h-8 w-8" />
                                </div>
                                <h3 className="text-xl font-bold text-gray-900">Security Check</h3>
                                <p className="text-gray-500 text-sm">Please enter the master admin password to view user credentials.</p>
                                <input
                                    type="password"
                                    value={adminPasswordInput}
                                    onChange={(e) => setAdminPasswordInput(e.target.value)}
                                    placeholder="Enter Admin Password"
                                    className="w-full px-4 py-3 bg-gray-50 border-2 border-transparent focus:border-red-500 rounded-xl outline-none transition-all text-center"
                                    onKeyDown={(e) => e.key === 'Enter' && verifyAdminPassword()}
                                    autoFocus
                                />
                                <div className="flex gap-3 mt-6">
                                    <button
                                        onClick={() => setViewingCredentials(null)}
                                        className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded-xl transition-all"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={verifyAdminPassword}
                                        className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl shadow-lg shadow-red-100 transition-all"
                                    >
                                        Verify
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-6">
                                <div className="h-16 w-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <Eye className="h-8 w-8" />
                                </div>
                                <h3 className="text-xl font-bold text-gray-900">User Credentials</h3>
                                <div className="bg-gray-50 rounded-2xl p-4 space-y-4 text-left border border-gray-100">
                                    <div>
                                        <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Full Name</label>
                                        <p className="text-gray-900 font-semibold">{viewingCredentials.name}</p>
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Username</label>
                                            <p className="text-primary-600 font-bold">@{viewingCredentials.username}</p>
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest block mb-1">Password</label>
                                            <p className="text-red-600 font-bold font-mono">
                                                {viewingCredentials.plainPassword || "********"}
                                            </p>
                                            {!viewingCredentials.plainPassword && (
                                                <p className="text-[10px] text-gray-400 italic mt-1">Hashed in database. Please reset password to see here.</p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    onClick={() => setViewingCredentials(null)}
                                    className="w-full py-4 bg-gray-900 hover:bg-black text-white font-bold rounded-2xl transition-all shadow-xl"
                                >
                                    Done
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}

export default UserManagement
