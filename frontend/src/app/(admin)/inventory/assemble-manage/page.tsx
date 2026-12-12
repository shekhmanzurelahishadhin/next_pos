"use client";
import { ASSEMBLY_TYPE } from "@/services/productAssemblyService";
import ProductAssemblyManage from "../components/ProductAssemblyManage";

export default function AssembleManagePage() {
  return <ProductAssemblyManage type={ASSEMBLY_TYPE.ASSEMBLE} />;
}
