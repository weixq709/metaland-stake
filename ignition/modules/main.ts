import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import MetaNodeModule from './MetaNode.js'
import MetaNodeStakeModule from "./MetaNodeStake.js";

export default buildModule("Main", (m) => {
    const { metaNode } = m.useModule(MetaNodeModule);
    const { metaNodeStake } = m.useModule(MetaNodeStakeModule);
    return { metaNode, metaNodeStake }
})