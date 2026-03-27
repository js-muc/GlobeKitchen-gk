// apps/web/app/admin/manual-sales/page.tsx
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { makeApi } from "@/lib/apiClient";
import { fetchAllEmployees } from "@/lib/employeeClient";
import { listMenuItems } from "@/lib/api.menu";
import {
  createManualSale,
  createBulkManualSales,
  updateManualSale,
  deleteManualSale,
  listManualSales,
  listManualSalesShifts,
  closeShift,
} from "@/lib/api.sales";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const formatKES = (v: number) =>
  new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(v || 0);

function todayYmd() {
  return new Date().toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

interface Employee {
  id: number;
  name: string;
  type?: string;
  role?: string;
}

interface MenuItem {
  id: number;
  name: string;
  priceSell: number;
  category: string | null;
  unit: string;
}

interface SaleLine {
  id: number;
  shiftId: number;
  itemId: number;
  item?: { id: number; name: string; priceSell: number };
  qty: number;
  unit: string;
  unitPrice: number;
  total: number;
  date: string;
  status: "ACTIVE" | "CANCELLED";
  note: string | null;
  shift?: {
    id: number;
    employeeId: number;
    date: string;
    waiterType: string;
  };
}

interface ShiftInfo {
  id: number;
  date: string;
  employeeId: number;
  employee?: { id: number; name: string };
  waiterType: string;
  grossSales: number;
  netSales: number;
  closedAt: string | null;
  openedAt: string;
  _count?: { lines: number };
}

/* ------------------------------------------------------------------ */
/* Main Component                                                      */
/* ------------------------------------------------------------------ */

export default function ManualSalesPage() {
  const api = makeApi();

  // State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Data
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [saleLines, setSaleLines] = useState<SaleLine[]>([]);
  const [shifts, setShifts] = useState<ShiftInfo[]>([]);

  // Filters
  const [filterDateFrom, setFilterDateFrom] = useState(todayYmd());
  const [filterDateTo, setFilterDateTo] = useState(todayYmd());
  const [filterEmployeeId, setFilterEmployeeId] = useState<string>("");

  // Form state - Add new sale
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState(todayYmd());
  const [selectedWaiterType, setSelectedWaiterType] = useState<"INSIDE" | "FIELD">("INSIDE");
  const [saleItems, setSaleItems] = useState<Array<{
    itemId: string;
    qty: string;
    unitPrice: string;
    note: string;
  }>>([]);

  // Edit state
  const [editingLineId, setEditingLineId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    qty: "",
    unitPrice: "",
    note: "",
  });

  /* ------------------------------------------------------------------ */
  /* Load initial data                                                  */
  /* ------------------------------------------------------------------ */

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [emps, items, lines, shfts] = await Promise.all([
        fetchAllEmployees(api),
        listMenuItems({ limit: 500 }),
        listManualSales({
          dateFrom: filterDateFrom,
          dateTo: filterDateTo,
          employeeId: filterEmployeeId ? Number(filterEmployeeId) : undefined,
        }),
        listManualSalesShifts({
          dateFrom: filterDateFrom,
          dateTo: filterDateTo,
          employeeId: filterEmployeeId ? Number(filterEmployeeId) : undefined,
        }),
      ]);
      setEmployees(emps);
      setMenuItems((items as any)?.items || []);
      setSaleLines((lines as any)?.data || []);
      setShifts((shfts as any)?.data || []);
    } catch (err: any) {
      console.error("loadData error:", err);
      setError(err.message || "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [api, filterDateFrom, filterDateTo, filterEmployeeId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  /* ------------------------------------------------------------------ */
  /* Handlers                                                           */
  /* ------------------------------------------------------------------ */

  // Add item to the sale list (before submitting)
  const handleAddItem = () => {
    setSaleItems([...saleItems, { itemId: "", qty: "1", unitPrice: "0", note: "" }]);
  };

  const handleRemoveItem = (index: number) => {
    setSaleItems(saleItems.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: string, value: string) => {
    const updated = [...saleItems];
    (updated[index] as any)[field] = value;
    
    // Auto-fill price when item is selected
    if (field === "itemId") {
      const item = menuItems.find(i => i.id === Number(value));
      if (item) {
        updated[index].unitPrice = String(item.priceSell);
      }
    }
    
    setSaleItems(updated);
  };

  // Submit bulk manual sales
  const handleSubmit = async () => {
    if (!selectedEmployeeId) {
      setError("Please select an employee");
      return;
    }
    if (saleItems.length === 0) {
      setError("Please add at least one item");
      return;
    }

    // Validate items
    const validItems = saleItems.filter(item => item.itemId && Number(item.qty) > 0);
    if (validItems.length === 0) {
      setError("Please fill in item details");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const items = validItems.map(item => ({
        itemId: Number(item.itemId),
        qty: Number(item.qty),
        unitPrice: Number(item.unitPrice) || 0,
        note: item.note || undefined,
      }));

      await createBulkManualSales({
        employeeId: Number(selectedEmployeeId),
        date: selectedDate,
        waiterType: selectedWaiterType,
        items,
      });

      setSuccess(`Successfully added ${items.length} sale(s)`);
      setSaleItems([]);
      loadData();
      // Notify other pages (admin dashboard, payroll) to refresh
      window.dispatchEvent(new Event('commission:changed'));
      window.dispatchEvent(new Event('daily-sales:changed'));
    } catch (err: any) {
      console.error("submit error:", err);
      setError(err.message || "Failed to create manual sales");
    } finally {
      setLoading(false);
    }
  };

  // Close shift handler
  const handleCloseShift = async (shiftId: number) => {
    if (!confirm("Are you sure you want to close this shift? This will finalize the sales for the day.")) {
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      await closeShift(shiftId);
      setSuccess("Shift closed successfully");
      loadData();
      // Notify other pages (admin dashboard, payroll) to refresh
      window.dispatchEvent(new Event('commission:changed'));
      window.dispatchEvent(new Event('daily-sales:changed'));
    } catch (err: any) {
      console.error("close shift error:", err);
      setError(err.message || "Failed to close shift");
    } finally {
      setLoading(false);
    }
  };

  // Start editing a line
  const handleStartEdit = (line: SaleLine) => {
    setEditingLineId(line.id);
    setEditForm({
      qty: String(line.qty),
      unitPrice: String(line.unitPrice),
      note: line.note || "",
    });
  };

  // Cancel editing
  const handleCancelEdit = () => {
    setEditingLineId(null);
    setEditForm({ qty: "", unitPrice: "", note: "" });
  };

  // Save edited line
  const handleSaveEdit = async () => {
    if (!editingLineId) return;

    setLoading(true);
    setError(null);

    try {
      await updateManualSale(editingLineId, {
        qty: Number(editForm.qty),
        unitPrice: Number(editForm.unitPrice),
        note: editForm.note || undefined,
      });

      setSuccess("Sale updated successfully");
      setEditingLineId(null);
      loadData();
      // Notify other pages (admin dashboard, payroll) to refresh
      window.dispatchEvent(new Event('commission:changed'));
      window.dispatchEvent(new Event('daily-sales:changed'));
    } catch (err: any) {
      console.error("update error:", err);
      setError(err.message || "Failed to update sale");
    } finally {
      setLoading(false);
    }
  };

  // Delete/cancel a line
  const handleDeleteLine = async (lineId: number) => {
    if (!confirm("Are you sure you want to cancel this sale?")) return;

    setLoading(true);
    setError(null);

    try {
      await deleteManualSale(lineId);
      setSuccess("Sale cancelled successfully");
      loadData();
      // Notify other pages (admin dashboard, payroll) to refresh
      window.dispatchEvent(new Event('commission:changed'));
      window.dispatchEvent(new Event('daily-sales:changed'));
    } catch (err: any) {
      console.error("delete error:", err);
      setError(err.message || "Failed to cancel sale");
    } finally {
      setLoading(false);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Render                                                             */
  /* ------------------------------------------------------------------ */

  return (
    <div style={{ padding: "20px", maxWidth: "1400px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "24px", fontWeight: "bold", marginBottom: "20px" }}>
        Manual Sales Entry
      </h1>
      <p style={{ marginBottom: "20px", color: "#666" }}>
        Use this page to manually enter sales when power is lost. You can add sales for past dates,
        edit incorrect entries, and close shifts to enable live updates.
      </p>

      {/* Error/Success Messages */}
      {error && (
        <div style={{ padding: "12px", backgroundColor: "#fee", color: "#c00", borderRadius: "4px", marginBottom: "16px" }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: "12px", backgroundColor: "#efe", color: "#060", borderRadius: "4px", marginBottom: "16px" }}>
          {success}
        </div>
      )}

      {/* Filters */}
      <div style={{ backgroundColor: "#f5f5f5", padding: "16px", borderRadius: "8px", marginBottom: "24px" }}>
        <h2 style={{ fontSize: "16px", fontWeight: "bold", marginBottom: "12px" }}>Filter Sales</h2>
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Date From</label>
            <input
              type="date"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              style={{ padding: "8px", border: "1px solid #ccc", borderRadius: "4px" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Date To</label>
            <input
              type="date"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              style={{ padding: "8px", border: "1px solid #ccc", borderRadius: "4px" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Employee</label>
            <select
              value={filterEmployeeId}
              onChange={(e) => setFilterEmployeeId(e.target.value)}
              style={{ padding: "8px", border: "1px solid #ccc", borderRadius: "4px", minWidth: "150px" }}
            >
              <option value="">All Employees</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.type})
                </option>
              ))}
            </select>
          </div>
          <div style={{ alignSelf: "flex-end" }}>
            <button
              onClick={loadData}
              disabled={loading}
              style={{
                padding: "8px 16px",
                backgroundColor: "#2563eb",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? "Loading..." : "Apply Filters"}
            </button>
          </div>
        </div>
      </div>

      {/* Add New Sales Form */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e5e5e5", padding: "16px", borderRadius: "8px", marginBottom: "24px" }}>
        <h2 style={{ fontSize: "16px", fontWeight: "bold", marginBottom: "12px" }}>Add Manual Sales</h2>
        
        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginBottom: "16px" }}>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Employee *</label>
            <select
              value={selectedEmployeeId}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              style={{ padding: "8px", border: "1px solid #ccc", borderRadius: "4px", minWidth: "150px" }}
            >
              <option value="">Select Employee</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.type})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Date *</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{ padding: "8px", border: "1px solid #ccc", borderRadius: "4px" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: "12px", marginBottom: "4px" }}>Type</label>
            <select
              value={selectedWaiterType}
              onChange={(e) => setSelectedWaiterType(e.target.value as "INSIDE" | "FIELD")}
              style={{ padding: "8px", border: "1px solid #ccc", borderRadius: "4px" }}
            >
              <option value="INSIDE">Inside</option>
              <option value="FIELD">Field</option>
            </select>
          </div>
        </div>

        {/* Items List */}
        <div style={{ marginBottom: "16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <h3 style={{ fontSize: "14px", fontWeight: "bold" }}>Items</h3>
            <button
              type="button"
              onClick={handleAddItem}
              style={{
                padding: "6px 12px",
                backgroundColor: "#16a34a",
                color: "white",
                border: "none",
                borderRadius: "4px",
                cursor: "pointer",
                fontSize: "12px",
              }}
            >
              + Add Item
            </button>
          </div>

          {saleItems.length === 0 && (
            <p style={{ color: "#666", fontSize: "14px", padding: "12px", backgroundColor: "#f9f9f9", borderRadius: "4px" }}>
              Click "Add Item" to add sale items
            </p>
          )}

          {saleItems.map((item, index) => (
            <div key={index} style={{ display: "flex", gap: "8px", marginBottom: "8px", alignItems: "flex-end" }}>
              <div style={{ flex: 2 }}>
                <label style={{ fontSize: "10px", color: "#666" }}>Item</label>
                <select
                  value={item.itemId}
                  onChange={(e) => handleItemChange(index, "itemId", e.target.value)}
                  style={{ width: "100%", padding: "6px", border: "1px solid #ccc", borderRadius: "4px" }}
                >
                  <option value="">Select Item</option>
                  {menuItems.map((mi) => (
                    <option key={mi.id} value={mi.id}>
                      {mi.name} ({formatKES(mi.priceSell)})
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: "10px", color: "#666" }}>Qty</label>
                <input
                  type="number"
                  min="1"
                  value={item.qty}
                  onChange={(e) => handleItemChange(index, "qty", e.target.value)}
                  style={{ width: "100%", padding: "6px", border: "1px solid #ccc", borderRadius: "4px" }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ fontSize: "10px", color: "#666" }}>Unit Price</label>
                <input
                  type="number"
                  min="0"
                  value={item.unitPrice}
                  onChange={(e) => handleItemChange(index, "unitPrice", e.target.value)}
                  style={{ width: "100%", padding: "6px", border: "1px solid #ccc", borderRadius: "4px" }}
                />
              </div>
              <div style={{ flex: 2 }}>
                <label style={{ fontSize: "10px", color: "#666" }}>Note</label>
                <input
                  type="text"
                  value={item.note}
                  onChange={(e) => handleItemChange(index, "note", e.target.value)}
                  placeholder="Optional note"
                  style={{ width: "100%", padding: "6px", border: "1px solid #ccc", borderRadius: "4px" }}
                />
              </div>
              <button
                type="button"
                onClick={() => handleRemoveItem(index)}
                style={{
                  padding: "6px 12px",
                  backgroundColor: "#dc2626",
                  color: "white",
                  border: "none",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        {/* Submit Button */}
        <button
          onClick={handleSubmit}
          disabled={loading || !selectedEmployeeId || saleItems.length === 0}
          style={{
            padding: "12px 24px",
            backgroundColor: loading ? "#94a3b8" : "#2563eb",
            color: "white",
            border: "none",
            borderRadius: "4px",
            cursor: loading ? "not-allowed" : "pointer",
            fontSize: "14px",
            fontWeight: "bold",
          }}
        >
          {loading ? "Saving..." : "Save Manual Sales"}
        </button>
      </div>

      {/* Shifts List */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e5e5e5", padding: "16px", borderRadius: "8px", marginBottom: "24px" }}>
        <h2 style={{ fontSize: "16px", fontWeight: "bold", marginBottom: "12px" }}>
          Shifts ({shifts.length})
        </h2>

        {shifts.length === 0 ? (
          <p style={{ padding: "20px", textAlign: "center", color: "#666" }}>
            No shifts found for the selected filters.
          </p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ backgroundColor: "#f5f5f5" }}>
                <th style={{ padding: "10px", textAlign: "left", fontSize: "12px" }}>Date</th>
                <th style={{ padding: "10px", textAlign: "left", fontSize: "12px" }}>Employee</th>
                <th style={{ padding: "10px", textAlign: "left", fontSize: "12px" }}>Type</th>
                <th style={{ padding: "10px", textAlign: "right", fontSize: "12px" }}>Net Sales</th>
                <th style={{ padding: "10px", textAlign: "center", fontSize: "12px" }}>Items</th>
                <th style={{ padding: "10px", textAlign: "center", fontSize: "12px" }}>Status</th>
                <th style={{ padding: "10px", textAlign: "center", fontSize: "12px" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((shift) => (
                <tr key={shift.id} style={{ borderBottom: "1px solid #e5e5e5" }}>
                  <td style={{ padding: "10px", fontSize: "13px" }}>
                    {shift.date ? shift.date.slice(0, 10) : "-"}
                  </td>
                  <td style={{ padding: "10px", fontSize: "13px" }}>
                    {shift.employee?.name || employees.find(e => e.id === shift.employeeId)?.name || "Unknown"}
                  </td>
                  <td style={{ padding: "10px", fontSize: "13px" }}>
                    {shift.waiterType}
                  </td>
                  <td style={{ padding: "10px", textAlign: "right", fontSize: "13px", fontWeight: "bold" }}>
                    {formatKES(Number(shift.netSales) || 0)}
                  </td>
                  <td style={{ padding: "10px", textAlign: "center", fontSize: "13px" }}>
                    {shift._count?.lines || 0}
                  </td>
                  <td style={{ padding: "10px", textAlign: "center", fontSize: "13px" }}>
                    <span style={{
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontSize: "11px",
                      backgroundColor: shift.closedAt ? "#dcfce7" : "#fef3c7",
                      color: shift.closedAt ? "#16a34a" : "#d97706",
                    }}>
                      {shift.closedAt ? "CLOSED" : "OPEN"}
                    </span>
                  </td>
                  <td style={{ padding: "10px", textAlign: "center" }}>
                    {!shift.closedAt && (
                      <button
                        onClick={() => handleCloseShift(shift.id)}
                        disabled={loading}
                        style={{
                          padding: "4px 12px",
                          backgroundColor: "#7c3aed",
                          color: "white",
                          border: "none",
                          borderRadius: "4px",
                          cursor: loading ? "not-allowed" : "pointer",
                          fontSize: "11px",
                        }}
                      >
                        Close Shift
                      </button>
                    )}
                    {shift.closedAt && (
                      <span style={{ fontSize: "11px", color: "#666" }}>Finalized</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Sales List */}
      <div style={{ backgroundColor: "#fff", border: "1px solid #e5e5e5", padding: "16px", borderRadius: "8px" }}>
        <h2 style={{ fontSize: "16px", fontWeight: "bold", marginBottom: "12px" }}>
          Manual Sales Records ({saleLines.length})
        </h2>

        {loading && saleLines.length === 0 ? (
          <p style={{ padding: "20px", textAlign: "center", color: "#666" }}>Loading...</p>
        ) : saleLines.length === 0 ? (
          <p style={{ padding: "20px", textAlign: "center", color: "#666" }}>
            No manual sales found for the selected filters.
          </p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ backgroundColor: "#f5f5f5" }}>
                <th style={{ padding: "10px", textAlign: "left", fontSize: "12px" }}>Date</th>
                <th style={{ padding: "10px", textAlign: "left", fontSize: "12px" }}>Employee</th>
                <th style={{ padding: "10px", textAlign: "left", fontSize: "12px" }}>Item</th>
                <th style={{ padding: "10px", textAlign: "right", fontSize: "12px" }}>Qty</th>
                <th style={{ padding: "10px", textAlign: "right", fontSize: "12px" }}>Unit Price</th>
                <th style={{ padding: "10px", textAlign: "right", fontSize: "12px" }}>Total</th>
                <th style={{ padding: "10px", textAlign: "center", fontSize: "12px" }}>Status</th>
                <th style={{ padding: "10px", textAlign: "center", fontSize: "12px" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {saleLines.map((line) => (
                <tr key={line.id} style={{ borderBottom: "1px solid #e5e5e5" }}>
                  <td style={{ padding: "10px", fontSize: "13px" }}>
                    {line.date ? line.date.slice(0, 10) : "-"}
                  </td>
                  <td style={{ padding: "10px", fontSize: "13px" }}>
                    {line.shift?.employeeId ? employees.find(e => e.id === line.shift?.employeeId)?.name || "Unknown" : "-"}
                  </td>
                  <td style={{ padding: "10px", fontSize: "13px" }}>
                    {line.item?.name || `Item #${line.itemId}`}
                  </td>
                  <td style={{ padding: "10px", textAlign: "right", fontSize: "13px" }}>
                    {editingLineId === line.id ? (
                      <input
                        type="number"
                        min="1"
                        value={editForm.qty}
                        onChange={(e) => setEditForm({ ...editForm, qty: e.target.value })}
                        style={{ width: "60px", padding: "4px", border: "1px solid #ccc", borderRadius: "4px" }}
                      />
                    ) : (
                      line.qty
                    )}
                  </td>
                  <td style={{ padding: "10px", textAlign: "right", fontSize: "13px" }}>
                    {editingLineId === line.id ? (
                      <input
                        type="number"
                        min="0"
                        value={editForm.unitPrice}
                        onChange={(e) => setEditForm({ ...editForm, unitPrice: e.target.value })}
                        style={{ width: "80px", padding: "4px", border: "1px solid #ccc", borderRadius: "4px" }}
                      />
                    ) : (
                      formatKES(line.unitPrice)
                    )}
                  </td>
                  <td style={{ padding: "10px", textAlign: "right", fontSize: "13px", fontWeight: "bold" }}>
                    {formatKES(line.total)}
                  </td>
                  <td style={{ padding: "10px", textAlign: "center", fontSize: "13px" }}>
                    <span style={{
                      padding: "2px 8px",
                      borderRadius: "4px",
                      fontSize: "11px",
                      backgroundColor: line.status === "ACTIVE" ? "#dcfce7" : "#fee2e2",
                      color: line.status === "ACTIVE" ? "#16a34a" : "#dc2626",
                    }}>
                      {line.status}
                    </span>
                  </td>
                  <td style={{ padding: "10px", textAlign: "center" }}>
                    {editingLineId === line.id ? (
                      <>
                        <button
                          onClick={handleSaveEdit}
                          disabled={loading}
                          style={{
                            padding: "4px 8px",
                            backgroundColor: "#16a34a",
                            color: "white",
                            border: "none",
                            borderRadius: "4px",
                            cursor: loading ? "not-allowed" : "pointer",
                            fontSize: "11px",
                            marginRight: "4px",
                          }}
                        >
                          Save
                        </button>
                        <button
                          onClick={handleCancelEdit}
                          style={{
                            padding: "4px 8px",
                            backgroundColor: "#6b7280",
                            color: "white",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "11px",
                          }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : line.status === "ACTIVE" ? (
                      <>
                        <button
                          onClick={() => handleStartEdit(line)}
                          disabled={loading}
                          style={{
                            padding: "4px 8px",
                            backgroundColor: "#2563eb",
                            color: "white",
                            border: "none",
                            borderRadius: "4px",
                            cursor: loading ? "not-allowed" : "pointer",
                            fontSize: "11px",
                            marginRight: "4px",
                          }}
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteLine(line.id)}
                          disabled={loading}
                          style={{
                            padding: "4px 8px",
                            backgroundColor: "#dc2626",
                            color: "white",
                            border: "none",
                            borderRadius: "4px",
                            cursor: loading ? "not-allowed" : "pointer",
                            fontSize: "11px",
                          }}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <span style={{ fontSize: "11px", color: "#666" }}>-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
