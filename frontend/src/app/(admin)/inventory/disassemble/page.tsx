"use client";
import { Suspense } from "react";
import AccessRoute from "@/routes/AccessRoute";
import { ASSEMBLY_TYPE } from "@/services/productAssemblyService";
import ProductAssemblyForm from "../components/ProductAssemblyForm";

// Disassemble Entry (?id=12 edits a pending entry)
export default function DisassembleEntryPage() {
  return (
    <AccessRoute requiredPermissions={["product-assembly.create", "product-assembly.edit"]}>
      <Suspense fallback={null}>
        <ProductAssemblyForm type={ASSEMBLY_TYPE.DISASSEMBLE} />
      </Suspense>
    </AccessRoute>
  );
}
