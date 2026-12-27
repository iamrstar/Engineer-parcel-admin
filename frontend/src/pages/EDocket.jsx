import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import { useAuth } from "../contexts/AuthContext";
import { CheckCircle, ArrowLeft, Download, UploadCloud } from "lucide-react";

// Helper functions for relative time
const getTimeAgo = (date) => {
    const seconds = Math.floor((new Date() - new Date(date)) / 1000);
    if (isNaN(seconds)) return "N/A";
    let interval = seconds / 31536000;
    if (interval > 1) return Math.floor(interval) + " years ago";
    interval = seconds / 2592000;
    if (interval > 1) return Math.floor(interval) + " months ago";
    interval = seconds / 86400;
    if (interval > 1) return Math.floor(interval) + " days ago";
    interval = seconds / 3600;
    if (interval > 1) return Math.floor(interval) + " hours ago";
    interval = seconds / 60;
    if (interval > 1) return Math.floor(interval) + " minutes ago";
    return Math.floor(seconds) + " seconds ago";
};

const isRecent = (date) => {
    if (!date) return false;
    const diff = new Date() - new Date(date);
    return diff < 3600000; // < 1 hour
};

export default function EDocket() {
    const { token } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [filterDate, setFilterDate] = useState(() => {
        const urlDate = searchParams.get("date");
        if (urlDate) return urlDate;
        const d = new Date();
        return d.toISOString().split('T')[0];
    });
    const [selectedBooking, setSelectedBooking] = useState(null);
    const [isVerifying, setIsVerifying] = useState(false);
    const [pincodeLoading, setPincodeLoading] = useState(false);
    const [pincodeStatuses, setPincodeStatuses] = useState({ 
        sender: { status: null, isEDL: false, edl: 0 }, 
        receiver: { status: null, isEDL: false, edl: 0 } 
    });
    const [vendorNotAssigned, setVendorNotAssigned] = useState(false);
    const [otherVendor, setOtherVendor] = useState(false);
    const [selectedIds, setSelectedIds] = useState([]);
    const [staffList, setStaffList] = useState([]);

    // Selection Handlers
    const toggleSelectAll = () => {
        const seedable = bookings.filter(b => b.adminVerified && !b.presentInMainDashboard);
        if (selectedIds.length === seedable.length && seedable.length > 0) {
            setSelectedIds([]);
        } else {
            setSelectedIds(seedable.map(b => b.bookingId));
        }
    };

    const toggleSelect = (id) => {
        setSelectedIds(prev =>
            prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
        );
    };

    // Pricing State
    const [pricing, setPricing] = useState({
        basePrice: 0,
        packagingCharge: 0,
        tax: 0,
        totalAmount: 0,
    });

    // Pricing Update Helper
    const updatePricing = (field, value) => {
        setPricing(prev => {
            const newPricing = { ...prev, [field]: value };
            const base = Number(field === 'basePrice' ? value : prev.basePrice) || 0;
            const packaging = Number(field === 'packagingCharge' ? value : prev.packagingCharge) || 0;
            
            if (field === 'basePrice' || field === 'packagingCharge') {
                const newTax = Math.round((base + packaging) * 0.18 * 100) / 100;
                newPricing.tax = newTax;
                newPricing.totalAmount = Math.round((base + packaging + newTax) * 100) / 100;
            } else if (field === 'tax') {
                const tax = Number(value) || 0;
                newPricing.totalAmount = Math.round((base + packaging + tax) * 100) / 100;
            }
            // If field is 'totalAmount', just keep the manual value
            return newPricing;
        });
    };

    const [editForm, setEditForm] = useState({});
    const [verifySuccess, setVerifySuccess] = useState(false);

    // PDF Selection State
    const [pdfModalOpen, setPdfModalOpen] = useState(false);
    const [pdfBooking, setPdfBooking] = useState(null);
    const [pdfOptions, setPdfOptions] = useState({
        receipt: true,
        label: true,
        declaration: true
    });

    const fetchBookings = async () => {
        setLoading(true);
        try {
            const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
            const res = await axios.get(
                `${import.meta.env.VITE_API_URL}/api/intake?date=${filterDate}&vendorNotAssigned=${vendorNotAssigned}`,
                { headers: { Authorization: `Bearer ${currentToken}` } }
            );
            setBookings(res.data);
        } catch (e) {
            console.error(e);
            toast.error("Failed to fetch intake bookings");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
        if (currentToken) {
            fetchBookings();
            axios.get(`${import.meta.env.VITE_API_URL}/api/users`, {
                headers: { Authorization: `Bearer ${currentToken}` }
            }).then((res) => {
                if (Array.isArray(res.data)) {
                    setStaffList(res.data.filter(u => ["admin", "office_admin", "agent", "staff"].includes(u.role)));
                }
            }).catch(() => {});
        }
    }, [token, filterDate, vendorNotAssigned]);

    // Handle deep-linked booking
    useEffect(() => {
        const id = searchParams.get("id");
        if (id && bookings.length > 0 && !selectedBooking) {
            const b = bookings.find(x => x.bookingId === id || x.trackingId === id);
            if (b) {
                setSelectedBooking(b);
                setEditForm({ ...b });
                setPricing({ ...b.pricing });
                // Clean up URL after opening
                searchParams.delete("id");
                searchParams.delete("date");
                setSearchParams(searchParams);
            }
        }
    }, [bookings, searchParams, selectedBooking]);

    const handleVerify = async (sendLink = true) => {
        if (!selectedBooking) return;
        setIsVerifying(true);
        try {
            const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
            await axios.post(
                `${import.meta.env.VITE_API_URL}/api/intake/verify`,
                {
                    bookingId: selectedBooking.bookingId,
                    pricing,
                    isVendorBooking: editForm.isVendorBooking,
                    vendorId: editForm.vendorId,
                    sendPaymentLink: sendLink,
                    ...editForm,
                },
                { headers: { Authorization: `Bearer ${currentToken}` } }
            );
            setVerifySuccess(true);
        } catch (error) {
            toast.error("Failed to verify booking");
        } finally {
            setIsVerifying(false);
        }
    };

    const handleSeed = async () => {
        if (selectedIds.length === 0) {
            toast.error("Please select at least one verified booking to sync.");
            return;
        }
        if (!window.confirm(`Finalize & Sync ${selectedIds.length} selected bookings?`)) return;

        try {
            const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
            const res = await axios.post(
                `${import.meta.env.VITE_API_URL}/api/intake/seed`,
                { ids: selectedIds },
                { headers: { Authorization: `Bearer ${currentToken}` } }
            );
            toast.success(`Successfully synced ${res.data.count} bookings to main dashboard.`);
            setSelectedIds([]); // Clear selection
            fetchBookings();
        } catch (error) {
            toast.error("Sync failed");
        }
    };

    const handleDownloadExcel = async () => {
        try {
            const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
            const res = await axios.get(
                `${import.meta.env.VITE_API_URL}/api/intake/excel?date=${filterDate}`,
                {
                    headers: { Authorization: `Bearer ${currentToken}` },
                    responseType: 'blob'
                }
            );
            const url = window.URL.createObjectURL(new Blob([res.data]));
            const a = document.createElement("a");
            a.href = url;
            a.download = `intake-bookings-${filterDate}.xlsx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
        } catch (error) {
            console.error(error);
            toast.error("Download Failed");
        }
    };

    // Pincode lookups
    useEffect(() => {
        const timer = setTimeout(() => {
            if (editForm.senderDetails?.pincode && String(editForm.senderDetails.pincode).length === 6) {
                handlePincodeLookup(editForm.senderDetails.pincode, "sender");
            } else if (pincodeStatuses.sender.status) {
                setPincodeStatuses(prev => ({ ...prev, sender: { status: null, isEDL: false, edl: 0 } }));
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [editForm.senderDetails?.pincode]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (editForm.receiverDetails?.pincode && String(editForm.receiverDetails.pincode).length === 6) {
                handlePincodeLookup(editForm.receiverDetails.pincode, "receiver");
            } else if (pincodeStatuses.receiver.status) {
                setPincodeStatuses(prev => ({ ...prev, receiver: { status: null, isEDL: false, edl: 0 } }));
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [editForm.receiverDetails?.pincode]);

    const handlePincodeLookup = async (pincode, type) => {
        if (!pincode || String(pincode).length < 6) return;
        setPincodeLoading(true);
        try {
            const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/pincodes?code=${pincode}`, {
                headers: { Authorization: `Bearer ${currentToken}` }
            });
            const data = res.data;
            if (data.available) {
                setPincodeStatuses(prev => ({ 
                    ...prev, 
                    [type]: { 
                        status: 'success', 
                        isEDL: data.isEDL || false, 
                        edl: data.edl || 0 
                    } 
                }));
                const section = type === "sender" ? "senderDetails" : "receiverDetails";
                setEditForm((prev) => ({
                    ...prev,
                    [section]: {
                        ...prev[section],
                        city: data.city,
                        state: data.state,
                    },
                }));
            } else {
                setPincodeStatuses(prev => ({ 
                    ...prev, 
                    [type]: { 
                        status: 'error', 
                        isEDL: false, 
                        edl: 0 
                    } 
                }));
            }
        } catch (error) {
            console.error(error);
            setPincodeStatuses(prev => ({ 
                ...prev, 
                [type]: { 
                    status: 'error', 
                    isEDL: false, 
                    edl: 0 
                } 
            }));
        } finally {
            setPincodeLoading(false);
        }
    };

    const getShipmentCategory = () => {
        const sender = editForm.senderDetails;
        const receiver = editForm.receiverDetails;
        if (!sender?.city || !receiver?.city) return "Unknown";

        if (receiver.city.toLowerCase().includes("port blair")) return "J&K / Port Blair";
        if (receiver.state?.toLowerCase().includes("jammu")) return "J&K / Port Blair";

        const regionalStates = ["bihar", "west bengal"];
        if (regionalStates.includes(receiver.state?.toLowerCase())) return "Regional (BR/WB)";

        if (sender.state === receiver.state) {
            if (sender.city === receiver.city) return "Intra-city";
            return "Inter-city";
        }
        return "Inter-state";
    };

    const calculateSuggestedPrice = () => {
        const pkg = editForm.packageDetails || {};
        const dims = pkg.dimensions || [{ length: 0, width: 0, height: 0 }];
        let totalVolWeight = 0;
        dims.forEach(d => {
            totalVolWeight += (Number(d.length) * Number(d.width) * Number(d.height)) / 2700;
        });
        
        let weight = Number(pkg.weight) || 0;
        if (pkg.weightUnit === 'g') weight = weight / 1000;

        const chargeableWeight = Math.max(totalVolWeight, weight);
        const suggestedPrice = chargeableWeight * 100;
        
        return Math.round(suggestedPrice * 100) / 100;
    };

    useEffect(() => {
        if (selectedBooking && editForm.packageDetails) {
            // Respect manual/negotiated pricing from agent
            // Only auto-calculate if pricingMode is NOT MANUAL OR if the admin has explicitly cleared the price (basePrice === 0)
            if (selectedBooking.pricing?.pricingMode === 'MANUAL' && 
                Number(pricing.basePrice) > 0 && 
                Number(pricing.basePrice) === selectedBooking.pricing.basePrice) {
                return;
            }

            const suggested = calculateSuggestedPrice();
            if (suggested > 0) {
                setPricing((prev) => ({ ...prev, basePrice: suggested }));
            }
        }
    }, [
        selectedBooking,
        editForm.packageDetails?.weight,
        editForm.packageDetails?.dimensions?.[0],
        editForm.receiverDetails?.city,
        editForm.receiverDetails?.state,
        editForm.serviceType,
        editForm.premiumItemType,
    ]);

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">E-Docket / Intake</h1>
                    <p className="text-sm text-gray-500 dark:text-gray-400">Verify packages submitted by agents and map them to the main system.</p>
                </div>

                {!selectedBooking && (
                    <div className="flex space-x-3">
                        <input
                            type="date"
                            value={filterDate}
                            onChange={(e) => setFilterDate(e.target.value)}
                            className="px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:outline-none focus:ring-1 focus:ring-primary-500 focus:border-primary-500"
                        />
                        <button
                            onClick={handleDownloadExcel}
                            className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-white/10 shadow-sm text-sm font-medium rounded-lg text-gray-700 dark:text-gray-300 bg-white dark:bg-[#1A1A1A] hover:bg-gray-50 dark:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500"
                        >
                            <Download className="w-4 h-4 mr-2" /> Excel
                        </button>
                        <button
                            onClick={handleSeed}
                            disabled={selectedIds.length === 0}
                            className={`inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition-all ${selectedIds.length > 0 ? 'scale-105 shadow-md' : 'opacity-50 cursor-not-allowed'}`}
                        >
                            <UploadCloud className="w-4 h-4 mr-2" /> 
                            {selectedIds.length > 0 ? `Finalize & Sync (${selectedIds.length})` : 'Finalize & Sync'}
                        </button>
                    </div>
                )}
            </div>

            {!selectedBooking && (
                <div className="mb-4 flex items-center gap-2 bg-amber-50 p-3 rounded-lg border border-amber-100 w-fit">
                    <input
                        type="checkbox"
                        id="vendorFilter"
                        checked={vendorNotAssigned}
                        onChange={(e) => setVendorNotAssigned(e.target.checked)}
                        className="w-4 h-4 text-primary-600 border-gray-300 dark:border-white/10 rounded focus:ring-primary-500"
                    />
                    <label htmlFor="vendorFilter" className="text-sm font-medium text-amber-800 cursor-pointer">
                        Show Vendor Not Assigned Only
                    </label>
                </div>
            )}

            {!selectedBooking ? (
                <div className="bg-white dark:bg-[#1A1A1A] rounded-xl shadow overflow-hidden border border-gray-200 dark:border-white/10">
                    <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-gray-50 dark:bg-[#111111]">
                                <tr>
                                    <th className="px-6 py-3 text-left w-10">
                                        <input
                                            type="checkbox"
                                            className="h-4 w-4 text-primary-600 border-gray-300 dark:border-white/10 rounded cursor-pointer bg-transparent dark:bg-[#111111] dark:text-white dark:border-white/10"
                                            checked={selectedIds.length === bookings.filter(b => b.adminVerified && !b.presentInMainDashboard).length && bookings.filter(b => b.adminVerified && !b.presentInMainDashboard).length > 0}
                                            onChange={toggleSelectAll}
                                        />
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">EP ID</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Agent</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Sender</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Receiver</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Status</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Vendor</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Track ID</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Verified</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Seeded</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Action</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Receipt</th>
                                </tr>
                            </thead>
                            <tbody className="bg-white dark:bg-[#1A1A1A] divide-y divide-gray-200">
                                {bookings.map((booking) => (
                                    <tr key={booking._id} className={`${selectedIds.includes(booking.bookingId) ? 'bg-orange-50' : 'hover:bg-primary-50/50'} transition-colors`}>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <input
                                                type="checkbox"
                                                className="h-4 w-4 text-primary-600 border-gray-300 dark:border-white/10 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed bg-transparent dark:bg-[#111111] dark:text-white dark:border-white/10"
                                                checked={selectedIds.includes(booking.bookingId)}
                                                onChange={() => toggleSelect(booking.bookingId)}
                                                disabled={!booking.adminVerified || booking.presentInMainDashboard}
                                            />
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-primary-600 font-mono">{booking.trackingId}</td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400">{booking.agentUsername || "System"}</td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="text-sm font-medium text-gray-900 dark:text-white">{booking.senderDetails?.name}</div>
                                            <div className="text-xs text-gray-500 dark:text-gray-400">{booking.senderDetails?.city}</div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="text-sm font-medium text-gray-900 dark:text-white">{booking.receiverDetails?.name}</div>
                                            <div className="text-xs text-gray-500 dark:text-gray-400">{booking.receiverDetails?.city}</div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <span
                                                className="inline-flex px-2 py-1 text-xs font-medium rounded-full bg-gray-100 dark:bg-[#111111] text-gray-700 dark:text-gray-300 cursor-help"
                                                title={`Current Location: ${booking.currentLocation || 'N/A'}\nLast Updated: ${new Date(booking.updatedAt).toLocaleString()}`}
                                            >
                                                {booking.status}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400 capitalize">
                                            {booking.vendorName || "-"}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400 font-mono">
                                            {booking.vendorTrackingId || "-"}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                                            {booking.adminVerified ? (
                                                <div className="flex flex-col">
                                                    <span className="inline-flex px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 text-green-800 w-max">Yes</span>
                                                    {booking.verifiedByName && (
                                                        <span className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">by {booking.verifiedByName}</span>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="inline-flex px-2 py-1 text-xs font-medium rounded-full bg-gray-100 dark:bg-[#111111] text-gray-500 dark:text-gray-400">No</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm">
                                            {booking.presentInMainDashboard ? (
                                                <div className="flex flex-col">
                                                    <span className="inline-flex items-center px-2.5 py-1 text-xs font-bold rounded-full bg-green-100 text-green-700 border border-green-200 shadow-sm w-max" title="Already in Main Dashboard">
                                                        <CheckCircle className="w-3 h-3 mr-1" />
                                                        Synced
                                                    </span>
                                                    {booking.seededByName && (
                                                        <span className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">by {booking.seededByName}</span>
                                                    )}
                                                </div>
                                            ) : booking.adminVerified ? (
                                                <span className="inline-flex items-center px-2.5 py-1 text-xs font-bold rounded-full bg-blue-50 text-blue-600 border border-blue-100" title="Ready to Sync">
                                                    Ready
                                                </span>
                                            ) : (
                                                <span className="text-gray-400 text-xs italic">Pending Verify</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                            <button
                                                onClick={() => {
                                                    setVerifySuccess(false);
                                                    setSelectedBooking(booking);
                                                    setPricing({
                                                        basePrice: booking.pricing?.basePrice || 0,
                                                        packagingCharge: booking.pricing?.packagingCharge || 0,
                                                        tax: booking.pricing?.tax || 0,
                                                        totalAmount: booking.pricing?.totalAmount || 0,
                                                    });
                                                    setEditForm({
                                                        senderDetails: booking.senderDetails,
                                                        receiverDetails: booking.receiverDetails,
                                                        packageDetails: {
                                                            ...booking.packageDetails,
                                                            description: booking.notes || booking.packageDetails?.description || "",
                                                            dimensions: Array.isArray(booking.packageDetails?.dimensions) 
                                                                ? booking.packageDetails.dimensions 
                                                                : [booking.packageDetails?.dimensions || {length: 0, width: 0, height: 0}]
                                                        },
                                                        serviceType: booking.serviceType,
                                                        premiumItemType: booking.premiumItemType || "",
                                                        trackingId: booking.trackingId,
                                                        vendorName: booking.vendorName || "",
                                                        vendorTrackingId: booking.vendorTrackingId || "",
                                                        estimatedDelivery: booking.estimatedDelivery || "",
                                                        insuranceRequired: booking.insuranceRequired || false,
                                                        notes: booking.notes || "",
                                                        isVendorBooking: booking.isVendorBooking || false,
                                                        vendorId: booking.vendorId || "",
                                                        salesAgent: typeof booking.salesAgent === "object" ? (booking.salesAgent?._id || "") : (booking.salesAgent || ""),
                                                        handlingAgent: typeof booking.handlingAgent === "object" ? (booking.handlingAgent?._id || "") : (booking.handlingAgent || ""),
                                                        packagingAgent: typeof booking.packagingAgent === "object" ? (booking.packagingAgent?._id || "") : (booking.packagingAgent || ""),
                                                        trackingAgent: typeof booking.trackingAgent === "object" ? (booking.trackingAgent?._id || "") : (booking.trackingAgent || ""),
                                                    });
                                                    setOtherVendor(false);
                                                }}
                                                className="text-primary-600 hover:text-primary-900 font-medium px-3 py-1.5 rounded-lg border border-primary-100 hover:bg-primary-50 transition-colors"
                                            >
                                                Verify/Edit
                                            </button>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-center">
                                            <button
                                                onClick={() => {
                                                    setPdfBooking(booking);
                                                    setPdfModalOpen(true);
                                                }}
                                                className="inline-flex items-center text-red-600 hover:text-red-900 font-bold px-3 py-1.5 rounded-lg border border-red-100 hover:bg-red-50 transition-all bg-red-50/30"
                                                title="Print Records"
                                            >
                                                <Download className="w-4 h-4 mr-1.5" />
                                                PDF
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {bookings.length === 0 && !loading && (
                                    <tr>
                                        <td colSpan="12" className="px-6 py-12 text-center text-gray-500 dark:text-gray-400 text-sm">No intake bookings found for this date.</td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                <div className="space-y-6 animate-in fade-in duration-300">
                    <div className="flex items-center justify-between bg-white dark:bg-[#1A1A1A] p-4 rounded-xl border border-gray-200 dark:border-white/10 shadow-sm">
                        <div className="flex items-center gap-4">
                            <button onClick={() => setSelectedBooking(null)} className="p-2 hover:bg-gray-100 dark:bg-[#111111] rounded-full transition-colors">
                                <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                            </button>
                            <div>
                                <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                    Verify Booking
                                    <span className="font-mono text-primary-600 bg-primary-50 px-2 rounded-md border border-primary-100 text-base py-0.5">{selectedBooking.trackingId}</span>
                                </h2>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                    <span className="inline-flex items-center px-2 py-0.5 text-xs font-bold rounded-full bg-orange-100 text-orange-800 border border-orange-200">
                                        Booked by Agent: {selectedBooking.agentUsername || "Agent"}
                                    </span>
                                    {selectedBooking.verifiedByName && (
                                        <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-green-50 text-green-700 border border-green-200">
                                            Verified by: {selectedBooking.verifiedByName}
                                        </span>
                                    )}
                                    {selectedBooking.seededByName && (
                                        <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                            Seeded by: {selectedBooking.seededByName}
                                        </span>
                                    )}
                                    {editForm.isVendorBooking && (
                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                            Vendor Booking: {editForm.vendorId}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {verifySuccess ? (
                        <div className="flex flex-col items-center justify-center py-24 bg-white dark:bg-[#1A1A1A] rounded-xl border border-gray-100 shadow-sm text-center space-y-4">
                            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center">
                                <CheckCircle className="w-10 h-10 text-green-600" />
                            </div>
                            <h3 className="text-2xl font-bold text-gray-900 dark:text-white">Booking Verified & Locked!</h3>
                            <p className="text-gray-500 dark:text-gray-400 max-w-md">The agent's submission has been checked, pricing updated, and the customer has been emailed a payment request link.</p>
                            <button onClick={() => { setVerifySuccess(false); setSelectedBooking(null); fetchBookings(); }} className="mt-6 px-6 py-3 bg-gray-900 text-white rounded-lg font-medium hover:bg-gray-800 transition-colors">
                                Back to List
                            </button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-20">
                            {/* Sender Card */}
                            <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-xl border border-gray-200 dark:border-white/10 shadow-sm space-y-4">
                                <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 border-b border-gray-200 dark:border-white/10 border-gray-100 pb-3">Sender Details</h3>
                                <div className="space-y-4">
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label><input value={editForm.senderDetails?.name || ''} onChange={(e) => setEditForm({ ...editForm, senderDetails: { ...editForm.senderDetails, name: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Phone</label><input value={editForm.senderDetails?.phone || ''} onChange={(e) => setEditForm({ ...editForm, senderDetails: { ...editForm.senderDetails, phone: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label><input value={editForm.senderDetails?.email || ''} onChange={(e) => setEditForm({ ...editForm, senderDetails: { ...editForm.senderDetails, email: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pincode</label>
                                            <div className="relative">
                                                <input
                                                    value={editForm.senderDetails?.pincode || ''}
                                                    onChange={(e) => setEditForm({ ...editForm, senderDetails: { ...editForm.senderDetails, pincode: e.target.value } })}
                                                    className={`w-full px-3 py-2.5 border rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 transition-colors ${pincodeStatuses.sender.status === 'success' ? 'border-green-500 bg-green-50 text-green-700' :
                                                        pincodeStatuses.sender.status === 'error' ? 'border-red-500 bg-red-50 text-red-700' :
                                                            'border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A]'
                                                        }`}
                                                />
                                                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                                    {pincodeStatuses.sender.isEDL && pincodeStatuses.sender.status === 'success' && (
                                                        <span className="bg-orange-100 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-orange-200">
                                                            EDL ({pincodeStatuses.sender.edl})
                                                        </span>
                                                    )}
                                                    {pincodeLoading && (
                                                        <svg className="animate-spin h-4 w-4 text-primary-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">City</label>
                                            <input value={editForm.senderDetails?.city || ''} onChange={(e) => setEditForm({ ...editForm, senderDetails: { ...editForm.senderDetails, city: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm bg-white dark:bg-[#1A1A1A] focus:ring-primary-500 focus:border-primary-500" />
                                        </div>
                                    </div>
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Full Address</label><input value={editForm.senderDetails?.address1 || ''} onChange={(e) => setEditForm({ ...editForm, senderDetails: { ...editForm.senderDetails, address1: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                </div>
                            </div>

                            {/* Receiver Card */}
                            <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-xl border border-gray-200 dark:border-white/10 shadow-sm space-y-4">
                                <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 border-b border-gray-200 dark:border-white/10 border-gray-100 pb-3">Receiver Details</h3>
                                <div className="space-y-4">
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Name</label><input value={editForm.receiverDetails?.name || ''} onChange={(e) => setEditForm({ ...editForm, receiverDetails: { ...editForm.receiverDetails, name: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Phone</label><input value={editForm.receiverDetails?.phone || ''} onChange={(e) => setEditForm({ ...editForm, receiverDetails: { ...editForm.receiverDetails, phone: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</label><input value={editForm.receiverDetails?.email || ''} onChange={(e) => setEditForm({ ...editForm, receiverDetails: { ...editForm.receiverDetails, email: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Pincode</label>
                                            <div className="relative">
                                                <input
                                                    value={editForm.receiverDetails?.pincode || ''}
                                                    onChange={(e) => setEditForm({ ...editForm, receiverDetails: { ...editForm.receiverDetails, pincode: e.target.value } })}
                                                    className={`w-full px-3 py-2.5 border rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 transition-colors ${pincodeStatuses.receiver.status === 'success' ? 'border-green-500 bg-green-50 text-green-700' :
                                                        pincodeStatuses.receiver.status === 'error' ? 'border-red-500 bg-red-50 text-red-700' :
                                                            'border-gray-300 dark:border-white/10 bg-white dark:bg-[#1A1A1A]'
                                                        }`}
                                                />
                                                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                                    {pincodeStatuses.receiver.isEDL && pincodeStatuses.receiver.status === 'success' && (
                                                        <span className="bg-orange-100 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full border border-orange-200">
                                                            EDL ({pincodeStatuses.receiver.edl})
                                                        </span>
                                                    )}
                                                    {pincodeLoading && (
                                                        <svg className="animate-spin h-4 w-4 text-primary-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">City</label>
                                            <input value={editForm.receiverDetails?.city || ''} onChange={(e) => setEditForm({ ...editForm, receiverDetails: { ...editForm.receiverDetails, city: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm bg-white dark:bg-[#1A1A1A] focus:ring-primary-500 focus:border-primary-500" />
                                        </div>
                                    </div>
                                    <div><label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Full Address</label><input value={editForm.receiverDetails?.address1 || ''} onChange={(e) => setEditForm({ ...editForm, receiverDetails: { ...editForm.receiverDetails, address1: e.target.value } })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" /></div>
                                </div>
                            </div>

                            {/* Package Card */}
                            <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-xl border border-gray-200 dark:border-white/10 shadow-sm space-y-4">
                                <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 border-b border-gray-200 dark:border-white/10 border-gray-100 pb-3">Package Logistics</h3>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Service Type</label>
                                        <select value={editForm.serviceType || ''} onChange={(e) => setEditForm({ ...editForm, serviceType: e.target.value })} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500">
                                            <option value="surface">Surface</option>
                                            <option value="air">Air</option>
                                            <option value="express">Express</option>
                                            <option value="premium">Premium</option>
                                            <option value="courier">Courier</option>
                                            <option value="shifting">Shifting</option>
                                            <option value="campus-parcel">Campus Parcel</option>
                                            <option value="international">International</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Actual Weight</label>
                                        <div className="flex gap-2">
                                            <input type="number" step="0.1" value={editForm.packageDetails?.weight || ''} onChange={(e) => setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, weight: e.target.value } })} className="flex-1 px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" />
                                            <select value={editForm.packageDetails?.weightUnit || 'g'} onChange={(e) => setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, weightUnit: e.target.value } })} className="w-20 px-2 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]">
                                                <option value="g">g</option>
                                                <option value="kg">kg</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Quantity (Boxes)</label>
                                        <select value={editForm.packageDetails?.boxQuantity || 1} onChange={(e) => {
                                            const qty = parseInt(e.target.value) || 1;
                                            const newDims = [...(editForm.packageDetails?.dimensions || [{length: 0, width: 0, height: 0}])];
                                            if (qty > newDims.length) {
                                                for (let i = newDims.length; i < qty; i++) {
                                                    newDims.push({ length: 0, width: 0, height: 0 });
                                                }
                                            } else {
                                                newDims.splice(qty);
                                            }
                                            setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, boxQuantity: qty, dimensions: newDims } });
                                        }} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 bg-white dark:bg-[#1A1A1A]">
                                            {[...Array(15)].map((_, i) => (
                                                <option key={i + 1} value={i + 1}>{i + 1} Box{i > 0 ? 'es' : ''}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Chargeable Wt.</label>
                                        <div className="flex gap-2">
                                            <input type="number" step="0.1" value={editForm.packageDetails?.chargeableWeight || ''} onChange={(e) => setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, chargeableWeight: e.target.value } })} placeholder="Auto" className="flex-1 px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500" />
                                            <select value={editForm.packageDetails?.chargeableWeightUnit || 'kg'} onChange={(e) => setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, chargeableWeightUnit: e.target.value } })} className="w-20 px-2 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 bg-white dark:bg-[#1A1A1A]">
                                                <option value="g">g</option>
                                                <option value="kg">kg</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-2">
                                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2 flex justify-between">
                                        Dimensions (L x W x H cm)
                                    </label>
                                    <div className="space-y-3 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                                        {(editForm.packageDetails?.dimensions?.length > 0 ? editForm.packageDetails.dimensions : [{length: 0, width: 0, height: 0}]).map((dim, index) => (
                                            <div key={index} className="flex gap-2 items-center">
                                                {(editForm.packageDetails?.dimensions?.length > 1) && (
                                                    <span className="text-xs font-bold text-gray-400 w-12">Box {index + 1}</span>
                                                )}
                                                <input type="number" placeholder="L" value={dim.length || ''} onChange={(e) => {
                                                    const newDims = [...editForm.packageDetails.dimensions];
                                                    newDims[index] = { ...newDims[index], length: Number(e.target.value) || 0 };
                                                    setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, dimensions: newDims } });
                                                }} className="w-full px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-1 focus:ring-primary-500" />
                                                
                                                <input type="number" placeholder="W" value={dim.width || ''} onChange={(e) => {
                                                    const newDims = [...editForm.packageDetails.dimensions];
                                                    newDims[index] = { ...newDims[index], width: Number(e.target.value) || 0 };
                                                    setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, dimensions: newDims } });
                                                }} className="w-full px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-1 focus:ring-primary-500" />
                                                
                                                <input type="number" placeholder="H" value={dim.height || ''} onChange={(e) => {
                                                    const newDims = [...editForm.packageDetails.dimensions];
                                                    newDims[index] = { ...newDims[index], height: Number(e.target.value) || 0 };
                                                    setEditForm({ ...editForm, packageDetails: { ...editForm.packageDetails, dimensions: newDims } });
                                                }} className="w-full px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-1 focus:ring-primary-500" />
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="pt-4 border-t border-gray-100 grid grid-cols-2 gap-4">
                                    <label className="flex items-center gap-2 cursor-pointer group p-2 bg-gray-50 dark:bg-[#111111] rounded-lg border border-gray-200 dark:border-white/10 hover:bg-white dark:bg-[#1A1A1A] transition-all">
                                        <input 
                                            type="checkbox" 
                                            checked={editForm.packageDetails?.fragile || false} 
                                            onChange={(e) => setEditForm({...editForm, packageDetails: {...editForm.packageDetails, fragile: e.target.checked}})}
                                            className="w-4 h-4 text-primary-600 border-gray-300 dark:border-white/10 rounded focus:ring-primary-500" 
                                        />
                                        <span className="text-sm font-bold text-gray-700 dark:text-gray-300 group-hover:text-primary-600 transition-colors">Fragile Item</span>
                                    </label>
                                    <label className="flex items-center gap-2 cursor-pointer group p-2 bg-gray-50 dark:bg-[#111111] rounded-lg border border-gray-200 dark:border-white/10 hover:bg-white dark:bg-[#1A1A1A] transition-all">
                                        <input 
                                            type="checkbox" 
                                            checked={editForm.insuranceRequired || false} 
                                            onChange={(e) => setEditForm({...editForm, insuranceRequired: e.target.checked})}
                                            className="w-4 h-4 text-primary-600 border-gray-300 dark:border-white/10 rounded focus:ring-primary-500" 
                                        />
                                        <span className="text-sm font-bold text-gray-700 dark:text-gray-300 group-hover:text-primary-600 transition-colors">Insurance</span>
                                    </label>
                                </div>

                                <div className="pt-2">
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Goods Description</label>
                                    <textarea 
                                        value={editForm.packageDetails?.description || ''} 
                                        onChange={(e) => setEditForm({...editForm, packageDetails: {...editForm.packageDetails, description: e.target.value}})}
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 text-sm"
                                        rows="2"
                                        placeholder="e.g. Clothes, Electronics, Documents..."
                                    />
                                </div>

                                <div className="mt-4 p-3 bg-primary-50 rounded-lg border border-primary-100 flex justify-between items-center text-sm">
                                    <span className="font-semibold text-primary-800">Shipment Category</span>
                                    <span className="bg-primary-600 text-white px-2 py-0.5 rounded text-xs">{getShipmentCategory()}</span>
                                </div>

                                <div className="pt-4 border-t border-gray-100 space-y-4">
                                    <h4 className="text-sm font-bold text-gray-600 dark:text-gray-400 uppercase">Vendor Alignment</h4>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Vendor Name</label>
                                            <select
                                                value={otherVendor ? "other" : (editForm.vendorName || "")}
                                                onChange={(e) => {
                                                    if (e.target.value === "other") {
                                                        setOtherVendor(true);
                                                        setEditForm({ ...editForm, vendorName: "" });
                                                    } else {
                                                        setOtherVendor(false);
                                                        setEditForm({ ...editForm, vendorName: e.target.value });
                                                    }
                                                }}
                                                className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500"
                                            >
                                                <option value="">No Vendor</option>
                                                <option value="delhivery">Delhivery</option>
                                                <option value="dtdc">DTDC</option>
                                                <option value="bluedart">Blue Dart</option>
                                                <option value="shiprocket">Shiprocket</option>
                                                <option value="other">Other</option>
                                            </select>
                                            {otherVendor && (
                                                <input
                                                    placeholder="Type Vendor Name"
                                                    value={editForm.vendorName || ""}
                                                    onChange={(e) => setEditForm({ ...editForm, vendorName: e.target.value })}
                                                    className="w-full mt-2 px-3 py-2 border border-gray-300 dark:border-white/10 rounded-lg focus:ring-primary-500"
                                                />
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Vendor Track ID</label>
                                            <input
                                                value={editForm.vendorTrackingId || ""}
                                                onChange={(e) => setEditForm({ ...editForm, vendorTrackingId: e.target.value })}
                                                placeholder="AWB / Track ID"
                                                className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500"
                                            />
                                        </div>
                                    </div>
                                    {editForm.isVendorBooking && (
                                        <div className="mt-2 p-2 bg-blue-50 border border-blue-100 rounded-lg">
                                            <p className="text-[10px] text-blue-700 font-bold uppercase">Linked Vendor Account</p>
                                            <p className="text-sm font-mono text-blue-900">{editForm.vendorId}</p>
                                        </div>
                                    )}
                                </div>
                                <div className="mt-4 pt-4 border-t border-gray-100">
                                    <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">Estimated Delivery (ETD)</label>
                                    <input
                                        value={editForm.estimatedDelivery || ""}
                                        onChange={(e) => setEditForm({ ...editForm, estimatedDelivery: e.target.value })}
                                        placeholder="e.g. 3-5 Business Days or March 30"
                                        className="w-full px-3 py-2.5 border border-primary-200 rounded-lg shadow-sm focus:ring-2 focus:ring-primary-500 bg-primary-50/30 text-primary-900 font-medium"
                                    />
                                    <p className="text-[10px] text-gray-400 mt-1 italic">This will be shared with the customer via email.</p>
                                </div>

                                {!editForm.isVendorBooking && (
                                    <div className="mt-4 pt-4 border-t border-gray-100 dark:border-white/10 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">Internal Role Attribution (Incentives)</h4>
                                            {(() => {
                                                const sName = staffList.find(s => s._id === editForm.salesAgent)?.name;
                                                const hName = staffList.find(s => s._id === editForm.handlingAgent)?.name;
                                                if (editForm.salesAgent && editForm.handlingAgent && editForm.salesAgent !== editForm.handlingAgent) {
                                                    return <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">Split: {sName || "Lead Gen"} (20%) + {hName || "Conversion"} (20%)</span>;
                                                }
                                                if (editForm.salesAgent || editForm.handlingAgent) {
                                                    return <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Full 40%: {sName || hName || "Assigned Staff"}</span>;
                                                }
                                                return null;
                                            })()}
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Lead Generation (Lead by)</label>
                                                <select
                                                    value={editForm.salesAgent || ""}
                                                    onChange={(e) => setEditForm({ ...editForm, salesAgent: e.target.value })}
                                                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg bg-white dark:bg-[#1A1A1A]"
                                                >
                                                    <option value="">None</option>
                                                    {staffList.map(st => <option key={st._id} value={st._id}>{st.name} ({st.role})</option>)}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Lead Conversion (Handled by)</label>
                                                <select
                                                    value={editForm.handlingAgent || ""}
                                                    onChange={(e) => setEditForm({ ...editForm, handlingAgent: e.target.value })}
                                                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg bg-white dark:bg-[#1A1A1A]"
                                                >
                                                    <option value="">None</option>
                                                    {staffList.map(st => <option key={st._id} value={st._id}>{st.name} ({st.role})</option>)}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Dispatch by</label>
                                                <select
                                                    value={editForm.packagingAgent || ""}
                                                    onChange={(e) => setEditForm({ ...editForm, packagingAgent: e.target.value })}
                                                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg bg-white dark:bg-[#1A1A1A]"
                                                >
                                                    <option value="">None</option>
                                                    {staffList.map(st => <option key={st._id} value={st._id}>{st.name} ({st.role})</option>)}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Tracking by</label>
                                                <select
                                                    value={editForm.trackingAgent || ""}
                                                    onChange={(e) => setEditForm({ ...editForm, trackingAgent: e.target.value })}
                                                    className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-white/10 rounded-lg bg-white dark:bg-[#1A1A1A]"
                                                >
                                                    <option value="">None</option>
                                                    {staffList.map(st => <option key={st._id} value={st._id}>{st.name} ({st.role})</option>)}
                                                </select>
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Pricing Card */}
                            <div className="bg-white dark:bg-[#1A1A1A] p-6 rounded-xl border border-gray-200 dark:border-white/10 shadow-sm flex flex-col justify-between space-y-4">
                                <div>
                                    <h3 className="text-lg font-bold text-gray-800 dark:text-gray-200 border-b border-gray-200 dark:border-white/10 border-gray-100 pb-3">Pricing & Verification</h3>
                                    <div className="grid grid-cols-2 gap-4 mt-4">
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Base Price ₹</label>
                                            <input type="number" value={pricing.basePrice} onChange={(e) => updatePricing('basePrice', e.target.value)} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 font-mono text-lg text-primary-700" />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Packaging Extra ₹</label>
                                            <input type="number" value={pricing.packagingCharge} onChange={(e) => updatePricing('packagingCharge', e.target.value)} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 font-mono text-lg" />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">GST (18%) ₹</label>
                                            <input type="number" value={pricing.tax} onChange={(e) => updatePricing('tax', e.target.value)} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 font-mono text-lg" />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Total Payable</label>
                                            <input type="number" onKeyDown={(e) => { if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault(); }} value={pricing.totalAmount} onChange={(e) => updatePricing('totalAmount', e.target.value)} className="w-full px-3 py-2.5 border border-gray-300 dark:border-white/10 rounded-lg shadow-sm focus:ring-primary-500 focus:border-primary-500 font-mono text-xl font-black text-green-600" />
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4 mt-8">
                                    <button
                                        onClick={() => handleVerify(false)}
                                        disabled={isVerifying}
                                        className="w-full py-4 bg-gray-800 hover:bg-gray-900 text-white font-bold rounded-xl shadow-lg transition-colors text-base flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                                    >
                                        Verify Only
                                    </button>
                                    <button
                                        onClick={() => handleVerify(true)}
                                        disabled={isVerifying}
                                        className="w-full py-4 bg-primary-600 hover:bg-primary-700 text-white font-bold rounded-xl shadow-lg transition-colors text-base flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                                    >
                                        Verify & Send Payment Link
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
            {/* PDF Options Modal */}
            {pdfModalOpen && (
                <div className="fixed inset-0 z-[60] overflow-y-auto">
                    <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
                        <div className="fixed inset-0 transition-opacity" aria-hidden="true" onClick={() => setPdfModalOpen(false)}>
                            <div className="absolute inset-0 bg-gray-500 opacity-75"></div>
                        </div>

                        <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

                        <div className="inline-block align-bottom bg-white dark:bg-[#1A1A1A] rounded-xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md sm:w-full border border-gray-100">
                            <div className="bg-white dark:bg-[#1A1A1A] px-6 pt-6 pb-4 sm:p-8 sm:pb-6">
                                <div className="sm:flex sm:items-start">
                                    <div className="mx-auto flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 sm:mx-0 sm:h-10 sm:w-10">
                                        <Download className="h-6 w-6 text-red-600" aria-hidden="true" />
                                    </div>
                                    <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                                        <h3 className="text-xl leading-6 font-bold text-gray-900 dark:text-white">
                                            Print Options
                                        </h3>
                                        <div className="mt-2">
                                            <p className="text-sm text-gray-500 dark:text-gray-400">
                                                Select which documents you want to include in the generated PDF for <span className="font-mono font-bold text-gray-700 dark:text-gray-300">{pdfBooking?.trackingId}</span>
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-6 space-y-4 bg-gray-50 dark:bg-[#111111] p-4 rounded-xl border border-gray-200 dark:border-white/10">
                                    <label className="flex items-center p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 hover:border-red-300 transition-colors cursor-pointer group">
                                        <input
                                            type="checkbox"
                                            checked={pdfOptions.receipt}
                                            onChange={(e) => setPdfOptions({ ...pdfOptions, receipt: e.target.checked })}
                                            className="h-5 w-5 text-red-600 border-gray-300 dark:border-white/10 rounded focus:ring-red-500 cursor-pointer"
                                        />
                                        <div className="ml-3">
                                            <span className="block text-sm font-bold text-gray-900 dark:text-white group-hover:text-red-700">Booking Receipt</span>
                                            <span className="block text-xs text-gray-500 dark:text-gray-400">Official proof of booking and charges</span>
                                        </div>
                                    </label>

                                    <label className="flex items-center p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 hover:border-red-300 transition-colors cursor-pointer group">
                                        <input
                                            type="checkbox"
                                            checked={pdfOptions.label}
                                            onChange={(e) => setPdfOptions({ ...pdfOptions, label: e.target.checked })}
                                            className="h-5 w-5 text-red-600 border-gray-300 dark:border-white/10 rounded focus:ring-red-500 cursor-pointer"
                                        />
                                        <div className="ml-3">
                                            <span className="block text-sm font-bold text-gray-900 dark:text-white group-hover:text-red-700">Shipping Label (A6)</span>
                                            <span className="block text-xs text-gray-500 dark:text-gray-400">Compact label with QR code for the box</span>
                                        </div>
                                    </label>

                                    <label className="flex items-center p-3 bg-white dark:bg-[#1A1A1A] rounded-lg border border-gray-200 dark:border-white/10 hover:border-red-300 transition-colors cursor-pointer group">
                                        <input
                                            type="checkbox"
                                            checked={pdfOptions.declaration}
                                            onChange={(e) => setPdfOptions({ ...pdfOptions, declaration: e.target.checked })}
                                            className="h-5 w-5 text-red-600 border-gray-300 dark:border-white/10 rounded focus:ring-red-500 cursor-pointer"
                                        />
                                        <div className="ml-3">
                                            <span className="block text-sm font-bold text-gray-900 dark:text-white group-hover:text-red-700">Self-Declaration Form</span>
                                            <span className="block text-xs text-gray-500 dark:text-gray-400">Legal declaration signed by sender</span>
                                        </div>
                                    </label>
                                </div>
                            </div>

                            <div className="bg-gray-50 dark:bg-[#111111] px-6 py-4 sm:px-8 sm:flex sm:flex-row-reverse gap-3">
                                <button
                                    type="button"
                                    onClick={async () => {
                                        if (!pdfOptions.receipt && !pdfOptions.label && !pdfOptions.declaration) {
                                            toast.error("Please select at least one document");
                                            return;
                                        }
                                        try {
                                            const currentToken = token || localStorage.getItem("adminToken") || localStorage.getItem("token");
                                            const response = await axios.get(
                                                `${import.meta.env.VITE_API_URL}/api/intake/receipt?id=${pdfBooking?.trackingId}&receipt=${pdfOptions.receipt}&label=${pdfOptions.label}&declaration=${pdfOptions.declaration}`,
                                                {
                                                    headers: { Authorization: `Bearer ${currentToken}` },
                                                    responseType: 'blob'
                                                }
                                            );
                                            const url = window.URL.createObjectURL(new Blob([response.data]));
                                            const link = document.createElement('a');
                                            link.href = url;
                                            link.setAttribute('download', `Booking_${pdfBooking?.trackingId}.pdf`);
                                            document.body.appendChild(link);
                                            link.click();
                                            link.remove();
                                            setPdfModalOpen(false);
                                            toast.success("PDF generated successfully");
                                        } catch (error) {
                                            toast.error("Failed to download PDF");
                                        }
                                    }}
                                    className="w-full inline-flex justify-center rounded-lg border border-transparent shadow-sm px-4 py-2 bg-red-600 text-base font-bold text-white hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 sm:ml-3 sm:w-auto sm:text-sm transition-all hover:scale-105"
                                >
                                    Download PDF
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPdfModalOpen(false)}
                                    className="mt-3 w-full inline-flex justify-center rounded-lg border border-gray-300 dark:border-white/10 shadow-sm px-4 py-2 bg-white dark:bg-[#1A1A1A] text-base font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:bg-[#111111] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 sm:mt-0 sm:ml-3 sm:w-auto sm:text-sm"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
