import { expect, assert } from "chai";
import hre from "hardhat";
import MetaNodeModule from "../ignition/modules/MetaNode.js";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/types";
import type { MetaNodeToken } from "../types/ethers-contracts";

const { ethers, provider, networkHelpers, ignition } = await hre.network.connect();

describe("Test MetaNode Token", function() {

    let metaNodeAddress: string
    let deployer: HardhatEthersSigner

    before(async function() {
        [deployer] = await ethers.getSigners();
    })

    it("Deploy MetaNode", async function(){
        console.log("[%s] Deploying MetaNode...", deployer.address);

        const { metaNode } = await ignition.deploy(MetaNodeModule, {
            defaultSender: deployer.address
        });
        metaNodeAddress = await metaNode.getAddress();
        console.log('MetaNode contract deployed at: %s', metaNodeAddress);
    })

    it("Check the initial balance", async function() {
        const metaNode = await ethers.getContractAt('MetaNodeToken', metaNodeAddress);
        const balance = await metaNode.balanceOf(deployer.address);
        expect(balance).to.be.equals(ethers.parseEther("10000000"));
    })
})
