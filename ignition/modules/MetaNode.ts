import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("MetaNodeModule", (m) => {
    const metaNode = m.contract("MetaNodeToken");
    return { metaNode }
})